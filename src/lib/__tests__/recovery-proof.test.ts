import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";

import { createRecoveryProof, RECOVERY_WINDOW_MS, verifyRecoveryProof } from "@/lib/recovery-proof";

const key = "k".repeat(32);
const user = "11111111-1111-4111-8111-111111111111";
const now = 1_800_000_000_000;

describe("password-reset proof", () => {
  test("a fresh proof verifies for the same reader and key", () => {
    expect(verifyRecoveryProof(createRecoveryProof(user, key, now), user, key, now + 1000)).toBe(
      true,
    );
  });
  test("it is bound to the reader who opened the link", () => {
    const proof = createRecoveryProof(user, key, now);
    expect(verifyRecoveryProof(proof, "22222222-2222-4222-8222-222222222222", key, now)).toBe(
      false,
    );
  });
  test("it is bound to this environment's key", () => {
    const proof = createRecoveryProof(user, key, now);
    expect(verifyRecoveryProof(proof, user, "x".repeat(32), now)).toBe(false);
  });
  test("it expires after the window", () => {
    const proof = createRecoveryProof(user, key, now);
    expect(verifyRecoveryProof(proof, user, key, now + RECOVERY_WINDOW_MS + 1)).toBe(false);
  });
  test("tampering with any part breaks it", () => {
    const decoded = Buffer.from(createRecoveryProof(user, key, now), "base64url").toString("utf8");
    const later = decoded.replace(/:(\d{13}):/, (_, t) => `:${Number(t) + 60_000}:`);
    expect(verifyRecoveryProof(Buffer.from(later).toString("base64url"), user, key, now)).toBe(
      false,
    );
  });
  test("a forged far-future expiry is refused even with a valid signature", () => {
    const payload = `1:${user}:${now + 10 * RECOVERY_WINDOW_MS}:${"a".repeat(32)}`;
    const forged = `${payload}:${createHmac("sha256", key).update(payload).digest("hex")}`;
    expect(verifyRecoveryProof(Buffer.from(forged).toString("base64url"), user, key, now)).toBe(
      false,
    );
  });
  test("missing, junk and oversized values are refused", () => {
    expect(verifyRecoveryProof(undefined, user, key, now)).toBe(false);
    expect(verifyRecoveryProof("not-a-proof", user, key, now)).toBe(false);
    expect(verifyRecoveryProof("a".repeat(401), user, key, now)).toBe(false);
  });
});
