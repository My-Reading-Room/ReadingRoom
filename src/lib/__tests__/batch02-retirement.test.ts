import { describe, expect, it } from "vitest";
import { chapterMethodAllowed } from "../legacy-chapter-policy";
import { createRecoveryProof, RECOVERY_WINDOW_MS, verifyRecoveryProof } from "../recovery-proof";

const user = "b9e63752-fcba-48fa-9d37-de703a0fdb48";
const secret = "test signing key has at least thirty-two bytes";
const t = Date.UTC(2026, 11, 2, 12, 0, 0);

describe("retirement of chapter entry", () => {
  it("rejects new chapter sessions and altered legacy chapter boundaries", () => {
    const old = { log_type: "chapters", chapter_from: 1, chapter_to: 3 };
    expect(chapterMethodAllowed("chapters", null, "1", "3")).toBe(false);
    expect(chapterMethodAllowed("chapters", old, "1", "4")).toBe(false);
    expect(chapterMethodAllowed("chapters", old, "1", "3")).toBe(true);
    expect(chapterMethodAllowed("pages", null, "", "")).toBe(true);
  });
});

describe("password recovery proof", () => {
  it("binds the approved link to the user, time, and server key", () => {
    const proof = createRecoveryProof(user, secret, t);
    expect(verifyRecoveryProof(proof, user, secret, t + 1000)).toBe(true);
    expect(verifyRecoveryProof(proof, "someone-else", secret, t + 1000)).toBe(false);
    expect(verifyRecoveryProof(proof, user, "another secret", t + 1000)).toBe(false);
    expect(verifyRecoveryProof(proof, user, secret, t + RECOVERY_WINDOW_MS + 1)).toBe(false);
    expect(verifyRecoveryProof(proof, user, secret, t - 1)).toBe(false);
  });
  it("rejects malformed and tampered cookies", () => {
    const proof = createRecoveryProof(user, secret, t);
    expect(verifyRecoveryProof("", user, secret, t)).toBe(false);
    expect(verifyRecoveryProof(proof.slice(0, -5) + "AAAAA", user, secret, t)).toBe(false);
    expect(verifyRecoveryProof("x".repeat(1000), user, secret, t)).toBe(false);
  });
});
