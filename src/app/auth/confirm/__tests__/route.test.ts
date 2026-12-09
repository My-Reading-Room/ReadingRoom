// /auth/confirm: email-link landing (#36). Supabase auth is mocked.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { RECOVERY_COOKIE, verifyRecoveryProof } from "@/lib/recovery-proof";

import { GET } from "../route";

const SITE = "https://reading.example";
const KEY = "k".repeat(32);
let verified: string | null = "user-1";
vi.mock("@/utils/supabase/env", () => ({ siteUrl: "https://reading.example" }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      verifyOtp: async () =>
        verified ? { data: { user: { id: verified } }, error: null } : { data: {}, error: {} },
      exchangeCodeForSession: async () =>
        verified ? { data: { user: { id: verified } }, error: null } : { data: {}, error: {} },
    },
  }),
}));

// A spoofed Host header must not change where the browser is sent.
const req = (query: string) =>
  new NextRequest(new URL(`/auth/confirm?${query}`, "https://evil.example"));

beforeEach(() => {
  verified = "user-1";
  process.env.AUTH_RECOVERY_SIGNING_KEY = KEY;
});
afterEach(() => {
  delete process.env.AUTH_RECOVERY_SIGNING_KEY;
});

describe("auth confirm", () => {
  test("a sign-up link goes to the safe next path on the canonical site", async () => {
    const res = await GET(req("token_hash=t&type=signup&next=/library"));
    expect(res.headers.get("location")).toBe(`${SITE}/library`);
    expect(res.cookies.get(RECOVERY_COOKIE)).toBeUndefined();
  });
  test("an external next path is ignored", async () => {
    const res = await GET(req("token_hash=t&type=signup&next=https://evil.example/x"));
    expect(new URL(res.headers.get("location")!).origin).toBe(SITE);
  });
  test("a reset link always goes to /reset-password with a proof for that reader", async () => {
    const res = await GET(req("code=c&type=recovery&next=/library"));
    expect(res.headers.get("location")).toBe(`${SITE}/reset-password`);
    const cookie = res.cookies.get(RECOVERY_COOKIE)!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.path).toBe("/reset-password");
    expect(verifyRecoveryProof(cookie.value, "user-1", KEY)).toBe(true);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  test("a failed reset link goes back to the request form, without a proof", async () => {
    verified = null;
    const res = await GET(req("code=c&type=recovery"));
    expect(res.headers.get("location")).toBe(`${SITE}/forgot-password?error=link`);
    expect(res.cookies.get(RECOVERY_COOKIE)).toBeUndefined();
  });
  test("without a signing key, a reset link is refused rather than half-working", async () => {
    delete process.env.AUTH_RECOVERY_SIGNING_KEY;
    const res = await GET(req("code=c&type=recovery"));
    expect(res.headers.get("location")).toBe(`${SITE}/forgot-password?error=link`);
    expect(res.cookies.get(RECOVERY_COOKIE)).toBeUndefined();
  });
  test("a failed sign-in link goes to login", async () => {
    verified = null;
    const res = await GET(req("token_hash=t&type=signup"));
    expect(res.headers.get("location")).toBe(`${SITE}/login?error=link`);
  });
});
