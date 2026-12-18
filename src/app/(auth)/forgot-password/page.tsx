import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthForm } from "../AuthForm";
import { requestPasswordReset } from "../actions";

export const metadata: Metadata = { title: "Forgot password" };

async function RecoveryNotice({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (error !== "link") return null;
  return (
    <p className="notice error" role="alert">
      That reset link is invalid or expired. Request a new one below.
    </p>
  );
}

export default function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  return (
    <>
      <p className="auth-sub">Enter your account email to request a password reset link.</p>
      <Suspense>
        <RecoveryNotice searchParams={searchParams} />
      </Suspense>
      <AuthForm
        action={requestPasswordReset}
        submitLabel="Send password reset link"
        fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]}
      />
      <p className="auth-foot">
        Remember your password? <Link href="/login">Back to sign in</Link>
      </p>
    </>
  );
}
