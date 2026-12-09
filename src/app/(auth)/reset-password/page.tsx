import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { RECOVERY_COOKIE, verifyRecoveryProof } from "@/lib/recovery-proof";
import { serverEnv } from "@/utils/server-env";
import { createClient } from "@/utils/supabase/server";

import { changeRecoveredPassword } from "../actions";
import { AuthForm } from "../AuthForm";

export const metadata: Metadata = { title: "Choose a new password" };

/** Reached only from a verified reset link (/auth/confirm), which sets the proof cookie. */
export default async function ResetPasswordPage() {
  const key = serverEnv.recoverySigningKey();
  const [supabase, cookieStore] = await Promise.all([createClient(), cookies()]);
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  const valid =
    !!key &&
    typeof userId === "string" &&
    verifyRecoveryProof(cookieStore.get(RECOVERY_COOKIE)?.value, userId, key);
  return (
    <>
      <p className="auth-sub">Choose a new password for My Reading Room.</p>
      {valid ? (
        <AuthForm
          action={changeRecoveredPassword}
          submitLabel="Update password"
          fields={[
            {
              name: "password",
              label: "New password (8+ characters)",
              type: "password",
              autoComplete: "new-password",
            },
            {
              name: "confirmPassword",
              label: "Confirm new password",
              type: "password",
              autoComplete: "new-password",
            },
          ]}
        />
      ) : (
        <p className="notice error" role="alert">
          This reset link has expired or was already used. Request a new one.
        </p>
      )}
      <p className="auth-foot">
        <Link href="/forgot-password">Request a new reset link</Link>
      </p>
    </>
  );
}
