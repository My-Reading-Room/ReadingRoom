import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";

import { safeRedirectPath } from "@/utils/safe-redirect";
import {
  RECOVERY_COOKIE,
  RECOVERY_WINDOW_MS,
  createRecoveryProof,
  recoverySigningKey,
} from "@/lib/recovery-proof";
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
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const recovery = type === "recovery";
  // Never forward a recovery token to arbitrary URL paths.
  const next = recovery ? "/reset-password" : safeRedirectPath(searchParams.get("next"));

  const supabase = await createClient();
  let verifiedUserId: string | null = null;
  let ok = false;

  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    ok = !error;
    if (ok) verifiedUserId = data.user?.id ?? data.session?.user?.id ?? null;
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
    if (ok) verifiedUserId = data.user?.id ?? data.session?.user?.id ?? null;
  }

  const fallback = recovery ? "/forgot-password?error=link" : "/login?error=link";
  const destination = new URL(ok && (!recovery || verifiedUserId) ? next : fallback, request.nextUrl.origin);
  const response = NextResponse.redirect(destination);
  response.headers.set("Cache-Control", "no-store");
  if (recovery && verifiedUserId) {
    response.cookies.set(RECOVERY_COOKIE, createRecoveryProof(verifiedUserId, recoverySigningKey()), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/reset-password",
      maxAge: RECOVERY_WINDOW_MS / 1000,
    });
  }
  return response;
}
