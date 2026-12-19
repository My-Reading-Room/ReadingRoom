import { describe, expect, test } from "vitest";

import { checkActivity, IDLE_DAYS } from "@/lib/session-policy";

const SESSION = "6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
const NOW = Date.UTC(2026, 11, 19, 12);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("checkActivity", () => {
  test("a new session, or no stamp yet, starts the clock now", () => {
    expect(checkActivity(undefined, SESSION, NOW)).toEqual({
      kind: "stamp",
      value: `${SESSION}.${NOW}`,
    });
    // A stamp from another sign-in (another session id) never signs this one out.
    expect(checkActivity(`other-session.${NOW - 90 * DAY}`, SESSION, NOW)).toEqual({
      kind: "stamp",
      value: `${SESSION}.${NOW}`,
    });
  });
  test("recent activity needs no new cookie; an hour later it's refreshed", () => {
    expect(checkActivity(`${SESSION}.${NOW - 10 * 60_000}`, SESSION, NOW)).toEqual({ kind: "ok" });
    expect(checkActivity(`${SESSION}.${NOW - 2 * HOUR}`, SESSION, NOW).kind).toBe("stamp");
  });
  test(`more than ${IDLE_DAYS} days idle signs the device out`, () => {
    expect(checkActivity(`${SESSION}.${NOW - IDLE_DAYS * DAY}`, SESSION, NOW).kind).toBe("stamp");
    expect(checkActivity(`${SESSION}.${NOW - IDLE_DAYS * DAY - 1}`, SESSION, NOW)).toEqual({
      kind: "expired",
    });
  });
  test("garbled or future stamps start over rather than signing anyone out", () => {
    for (const bad of ["", "nonsense", `${SESSION}.abc`, `${SESSION}.${NOW + 2 * DAY}`])
      expect(checkActivity(bad, SESSION, NOW).kind).toBe("stamp");
  });
});
