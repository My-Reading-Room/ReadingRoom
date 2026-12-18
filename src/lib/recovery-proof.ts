// Proof that this browser just opened a verified password-reset link (#36,
// Cy's Batch 02). Opening the link signs the reader in, but changing the
// password also requires this short-lived, HttpOnly, HMAC-signed cookie, so an
// ordinary (for example stolen) session can't change the password on its own.
// It stays valid for its whole window and is cleared once the password changes.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const RECOVERY_COOKIE = "rr-recovery";
export const RECOVERY_WINDOW_MS = 20 * 60 * 1000;

const sign = (data: string, key: string) => createHmac("sha256", key).update(data).digest("hex");

export function createRecoveryProof(userId: string, key: string, now = Date.now()): string {
  const payload = `1:${userId}:${now + RECOVERY_WINDOW_MS}:${randomBytes(16).toString("hex")}`;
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
    const parts = Buffer.from(value, "base64url").toString("utf8").split(":");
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
