"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { RECOVERY_COOKIE, verifyRecoveryProof } from "@/lib/recovery-proof";
import { rateLimit } from "@/utils/api/rate-limit";
import { safeRedirectPath } from "@/utils/safe-redirect";
import { serverEnv } from "@/utils/server-env";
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
      emailRedirectTo: `${siteUrl}/auth/confirm`,
    },
  });

  if (error) {
    return {
      error: "Could not create the account. Try again in a moment.",
      values: keep(formData, "displayName", "email"),
    };
  }
  if (data.session) redirect("/");

  return { message: "Check your email for a link to confirm your account." };
}

const resetEmailSchema = z.object({ email: z.email().max(320) });
const RESET_REQUESTED = "If an account exists for that email, a password reset link is on its way.";

/**
 * Email a reset link. The reply is the same whether or not the account
 * exists, and whether or not this email was rate-limited, so it reveals nothing.
 */
export async function requestPasswordReset(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = resetEmailSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter a valid email address." };
  const email = parsed.data.email.toLowerCase();
  // On top of Supabase Auth's own email limits.
  if (!rateLimit(`password-reset:${email}`, { limit: 3, windowMs: 60 * 60_000 }).ok)
    return { message: RESET_REQUESTED };
  const supabase = await createClient();
  // The redirect must be allowed in the project's Auth URL configuration.
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl.replace(/\/$/, "")}/auth/confirm?type=recovery`,
  });
  return { message: RESET_REQUESTED };
}

const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Use at least 8 characters.")
      .max(256, "Use at most 256 characters."),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

/**
 * Set a new password, only with a fresh proof from a verified reset link
 * (src/lib/recovery-proof.ts), never from an ordinary session. Afterwards every
 * session is signed out, including any an attacker might have had.
 */
export async function changeRecoveredPassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const key = serverEnv.recoverySigningKey();
  const [supabase, cookieStore] = await Promise.all([createClient(), cookies()]);
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!key || !userId || !verifyRecoveryProof(cookieStore.get(RECOVERY_COOKIE)?.value, userId, key))
    return { error: "This reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "Could not update your password. Request a new link and try again." };
  cookieStore.delete({ name: RECOVERY_COOKIE, path: "/reset-password" });
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login?reset=success");
}
