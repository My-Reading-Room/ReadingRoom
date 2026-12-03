import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";

import { RECOVERY_COOKIE, recoverySigningKey, verifyRecoveryProof } from "@/lib/recovery-proof";
import { createClient } from "@/utils/supabase/server";

import { AuthForm } from "../AuthForm";
import { changeRecoveredPassword } from "../actions";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const [{ data, error }, cookieStore] = await Promise.all([supabase.auth.getClaims(), cookies()]);
  const valid =
    !error &&
    data?.claims?.sub &&
    verifyRecoveryProof(
      cookieStore.get(RECOVERY_COOKIE)?.value,
      data.claims.sub,
      recoverySigningKey(),
    );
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
          The password reset session is missing or expired.
        </p>
      )}
      <p className="auth-foot">
        <Link href="/forgot-password">Request another password reset link</Link>
      </p>
    </>
  );
}
