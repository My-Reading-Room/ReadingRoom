// Session lifetime policy (#18): a device is signed out after IDLE_DAYS
// without using the app. Using it keeps you signed in.
//
// Supabase's own inactivity timeout needs a paid plan, so src/utils/supabase/proxy.ts
// enforces this with an httpOnly cookie holding "<session id>.<last active ms>".
// The session id ties the stamp to one sign-in: any new session (password,
// email link, another account) starts a fresh stamp, whatever route it took.

export const IDLE_DAYS = 30;
export const LAST_ACTIVE_COOKIE = "rr_last_active";

const DAY_MS = 86_400_000;
/** Rewrite the stamp at most this often, so most requests set no cookie. */
const REFRESH_MS = 3_600_000;

export type ActivityCheck =
  /** Idle too long: sign this device out. */
  | { kind: "expired" }
  /** Write a new stamp (new session, missing/garbled stamp, or an old one). */
  | { kind: "stamp"; value: string }
  | { kind: "ok" };

export function checkActivity(
  stamp: string | undefined,
  sessionId: string,
  now: number,
): ActivityCheck {
  const fresh: ActivityCheck = { kind: "stamp", value: `${sessionId}.${now}` };
  const match = /^([0-9a-f-]{1,64})\.(\d{1,16})$/i.exec(stamp ?? "");
  // Missing, garbled or from another session: this session's activity starts now.
  if (!match || match[1] !== sessionId) return fresh;
  const last = Number(match[2]);
  if (!Number.isSafeInteger(last) || last > now + REFRESH_MS) return fresh;
  if (now - last > IDLE_DAYS * DAY_MS) return { kind: "expired" };
  return now - last >= REFRESH_MS ? fresh : { kind: "ok" };
}

/** Cookie options: long-lived (the stamp's value decides), never readable by scripts. */
export const lastActiveCookieOptions = (secure: boolean) => ({
  httpOnly: true,
  secure,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 400 * 24 * 60 * 60,
});
