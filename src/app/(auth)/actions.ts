"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { safeRedirectPath } from "@/utils/safe-redirect";
import { siteUrl } from "@/utils/supabase/env";
import { createClient } from "@/utils/supabase/server";

export type AuthFormState = {
  error?: string;
  message?: string;
  /** Non-secret values to refill after a failed submit (never passwords). */
  values?: Record<string, string>;
};

function keep(formData: FormData, ...names: string[]): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, String(formData.get(name) ?? "")]));
}

const signInSchema = z.object({
  email: z.email().max(320),
  password: z.string().min(1).max(256),
  next: z.string().optional(),
});

const signUpSchema = z.object({
  displayName: z.string().trim().min(1, "Enter a display name.").max(60),
  email: z.email("Enter a valid email address.").max(320),
  password: z.string().min(8, "Use at least 8 characters.").max(256, "Use at most 256 characters."),
});

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: "Enter your email and password.", values: keep(formData, "email") };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  // Same message for unknown email and wrong password, so the form can't be
  // used to discover which addresses have accounts.
  if (error) {
    return {
      error: "Incorrect email or password, or the email isn't confirmed yet.",
      values: keep(formData, "email"),
    };
  }

  redirect(safeRedirectPath(parsed.data.next));
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Check the form.",
      values: keep(formData, "displayName", "email"),
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName },
      emailRedirectTo: `${siteUrl}/auth/confirm?next=/welcome`,
    },
  });

  if (error) {
    return {
      error: "Could not create the account. Try again in a moment.",
      values: keep(formData, "displayName", "email"),
    };
  }
  if (data.session) redirect("/welcome");

  return { message: "Check your email for a link to confirm your account." };
}

const resetEmailSchema = z.object({ email: z.email().max(320) });
const newPasswordSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters.").max(256),
    confirmPassword: z.string().min(1),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

/** Always use an account-agnostic success response to avoid email enumeration. */
export async function requestPasswordReset(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = resetEmailSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter a valid email address." };
  const supabase = await createClient();
  // Supabase Auth's built-in email sending limits protect this endpoint. The
  // redirect must be allowlisted in the project's Auth URL configuration.
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl.replace(/\/$/, "")}/auth/confirm?type=recovery&next=/reset-password`,
  });
  return {
    message: "If an account exists for that email, a password reset link will arrive shortly.",
  };
}

/** Update only after a verified recovery email, never from an arbitrary session. */
export async function changeRecoveredPassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { cookies } = await import("next/headers");
  const { RECOVERY_COOKIE, recoverySigningKey, verifyRecoveryProof } =
    await import("@/lib/recovery-proof");
  const cookieStore = await cookies();
  const supabase = await createClient();
  const { data, error: claimsError } = await supabase.auth.getClaims();
  const proof = cookieStore.get(RECOVERY_COOKIE)?.value;
  if (
    claimsError ||
    !data?.claims?.sub ||
    !verifyRecoveryProof(proof, data.claims.sub, recoverySigningKey())
  ) {
    return { error: "This reset session has expired. Request a new password reset link." };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "Could not update your password. Request a new link if needed." };
  cookieStore.set(RECOVERY_COOKIE, "", { path: "/reset-password", maxAge: 0 });
  await supabase.auth.signOut();
  redirect("/login?reset=success");
}
