import type { EmailOtpType, Session } from "@supabase/supabase-js";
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
 * How Supabase says this session was created (the access token's `amr` claim).
 * The token comes straight from the auth server's response, not from the link.
 */
function authMethods(session: Session | null | undefined): string[] {
  try {
    const payload = JSON.parse(
      Buffer.from(session?.access_token.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
    return Array.isArray(payload.amr) ? payload.amr.map((m: { method?: string }) => m.method) : [];
  } catch {
    return [];
  }
}

/**
 * Landing point for links in Supabase auth emails. Handles both the
 * token_hash template (works across devices) and the PKCE ?code= redirect.
 * Whether a link was a password reset is decided by Supabase (the session's
 * `amr`), never by the URL: only then does it go to /reset-password with the
 * proof that page requires (src/lib/recovery-proof.ts).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");

  const supabase = await createClient();
  let session: Session | null = null;
  // `type` only picks the check; Supabase verifies the token against it.
  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) session = data.session;
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) session = data.session;
  }

  const userId = session?.user?.id ?? null;
  const recovered = authMethods(session).includes("recovery");
  const key = recovered ? serverEnv.recoverySigningKey() : null;
  const ok = Boolean(userId) && (!recovered || Boolean(key));
  const next = recovered ? "/reset-password" : safeRedirectPath(searchParams.get("next"));
  // Only which error page to show; it grants nothing.
  const failed =
    type === "recovery" || recovered ? "/forgot-password?error=link" : "/login?error=link";
  // The canonical origin, never the request's Host header: the session cookies
  // were just set for this site, and a spoofed host must not redirect elsewhere.
  const response = NextResponse.redirect(new URL(ok ? next : failed, siteUrl));
  response.headers.set("Cache-Control", "no-store");
  if (ok && recovered && key && userId) {
    response.cookies.set(RECOVERY_COOKIE, createRecoveryProof(userId, key), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/reset-password",
      maxAge: RECOVERY_WINDOW_MS / 1000,
    });
  }
  return response;
}
