import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";

import { createRecoveryProof, RECOVERY_COOKIE, RECOVERY_WINDOW_MS } from "@/lib/recovery-proof";
import { safeRedirectPath } from "@/utils/safe-redirect";
import { serverEnv } from "@/utils/server-env";
import { siteUrl } from "@/utils/supabase/env";
import { createClient } from "@/utils/supabase/server";

const OTP_TYPES: EmailOtpType[] = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
];

/**
 * Landing point for links in Supabase auth emails. Handles both the
 * token_hash template (works across devices) and the PKCE ?code= redirect.
 * A verified password-reset link always goes to /reset-password, with the
 * proof cookie that page requires (src/lib/recovery-proof.ts).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const recovery = type === "recovery";
  // A reset link never forwards anywhere else.
  const next = recovery ? "/reset-password" : safeRedirectPath(searchParams.get("next"));

  const supabase = await createClient();
  let userId: string | null = null;

  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) userId = data.user?.id ?? null;
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) userId = data.user?.id ?? null;
  }

  const key = recovery ? serverEnv.recoverySigningKey() : null;
  const failed = recovery ? "/forgot-password?error=link" : "/login?error=link";
  const ok = userId && (!recovery || key);
  // The canonical origin, never the request's Host header: the session cookies
  // were just set for this site, and a spoofed host must not redirect elsewhere.
  const response = NextResponse.redirect(new URL(ok ? next : failed, siteUrl));
  response.headers.set("Cache-Control", "no-store");
  if (ok && recovery && key) {
    response.cookies.set(RECOVERY_COOKIE, createRecoveryProof(userId!, key), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/reset-password",
      maxAge: RECOVERY_WINDOW_MS / 1000,
    });
  }
  return response;
}
