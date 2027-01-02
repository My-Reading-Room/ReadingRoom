import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { IDLE_DAYS } from "@/lib/session-policy";
import { safeRedirectPath } from "@/utils/safe-redirect";

import { signIn } from "../actions";
import { AuthForm } from "../AuthForm";

export const metadata: Metadata = { title: "Sign in" };

type LoginSearchParams = Promise<{
  next?: string | string[];
  error?: string | string[];
  reset?: string | string[];
  expired?: string | string[];
  deleted?: string | string[];
}>;

async function LoginForm({ searchParams }: { searchParams: LoginSearchParams }) {
  const { next, error, reset, expired, deleted } = await searchParams;

  return (
    <>
      {error === "link" && (
        <div className="notice error" role="alert">
          That link is invalid or has expired. Sign in, or request a new link.
        </div>
      )}
      {expired === "1" && (
        <div className="notice" role="status">
          You were signed out after {IDLE_DAYS} days without using the app. Sign in again to
          continue.
        </div>
      )}
      {deleted === "1" && (
        <div className="notice" role="status">
          Your account and everything in it have been deleted.
        </div>
      )}
      {reset === "success" && (
        <div className="notice" role="status">
          Password updated. Sign in with your new password.
        </div>
      )}
      <AuthForm
        action={signIn}
        submitLabel="Sign in"
        hidden={{ next: safeRedirectPath(next) }}
        fields={[
          { name: "email", label: "Email", type: "email", autoComplete: "email" },
          {
            name: "password",
            label: "Password",
            type: "password",
            autoComplete: "current-password",
          },
        ]}
      />
    </>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <p className="auth-sub">Good to see you. Your books are where you left them.</p>
      <Suspense>
        <LoginForm searchParams={searchParams} />
      </Suspense>
      <p className="auth-foot">
        <Link href="/forgot-password">Forgot your password?</Link>
      </p>
      <p className="auth-foot">
        New here? <Link href="/signup">Create an account</Link>
      </p>
    </>
  );
}
