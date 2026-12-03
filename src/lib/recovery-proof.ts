/** One-use-of-link proof for the password reset page, tied to a verified user session.
 * The cookie is short lived, HttpOnly, and HMAC authenticated. The signing key
 * must be a private, randomly generated server environment value.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const RECOVERY_COOKIE = "rr-recovery";
export const RECOVERY_WINDOW_MS = 20 * 60 * 1000;

export function recoverySigningKey(): string {
  const key = process.env.AUTH_RECOVERY_SIGNING_KEY;
  if (!key || key.length < 32) {
    throw new Error("Configure AUTH_RECOVERY_SIGNING_KEY (at least 32 random characters).");
  }
  return key;
}

const sign = (data: string, key: string) => createHmac("sha256", key).update(data).digest("hex");

export function createRecoveryProof(userId: string, key: string, now = Date.now()): string {
  const expires = now + RECOVERY_WINDOW_MS;
  const payload = `1:${userId}:${expires}:${randomBytes(16).toString("hex")}`;
  return Buffer.from(`${payload}:${sign(payload, key)}`, "utf8").toString("base64url");
}

export function verifyRecoveryProof(
  value: string | undefined,
  userId: string,
  key: string,
  now = Date.now(),
): boolean {
  if (!value || value.length > 400) return false;
  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    const parts = decoded.split(":");
    if (parts.length !== 5 || parts[0] !== "1" || parts[1] !== userId) return false;
    if (!/^\d{13}$/.test(parts[2]) || !/^[a-f0-9]{32}$/.test(parts[3])) return false;
    if (!/^[a-f0-9]{64}$/.test(parts[4])) return false;
    const expires = Number(parts[2]);
    if (expires < now || expires > now + RECOVERY_WINDOW_MS) return false;
    const expected = Buffer.from(sign(parts.slice(0, 4).join(":"), key), "hex");
    const actual = Buffer.from(parts[4], "hex");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
