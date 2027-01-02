import { test } from "vitest";
import assert from "node:assert/strict";

import { surroundingsAt, yearSeason } from "@/lib/surroundings";

test("seasons go by whole months, and are the other way round in the south", () => {
  const year = (zone: string) => [12, 2, 3, 5, 6, 8, 9, 11].map((m) => yearSeason(m, zone));
  const north = ["winter", "winter", "spring", "spring", "summer", "summer", "fall", "fall"];
  const south = ["summer", "summer", "fall", "fall", "winter", "winter", "spring", "spring"];
  for (const zone of ["America/New_York", "Europe/London", "Asia/Tokyo", "Africa/Cairo", "UTC"])
    assert.deepEqual(year(zone), north, zone);
  for (const zone of [
    "Australia/Sydney",
    "Pacific/Auckland",
    "America/Argentina/Buenos_Aires",
    "America/Sao_Paulo",
    "Africa/Johannesburg",
  ])
    assert.deepEqual(year(zone), south, zone);
});

test("no season near the equator", () => {
  for (const zone of ["Asia/Singapore", "Africa/Nairobi", "Pacific/Honolulu", "America/Bogota"])
    assert.equal(yearSeason(1, zone), null, zone);
});

test("time and month are the reader's own, not the server's", () => {
  // 2 am UTC on March 1 is still the evening of February 28 in New York.
  const now = new Date("2027-03-01T02:00:00Z");
  assert.deepEqual(surroundingsAt(now, "America/New_York"), { time: "night", season: "winter" });
  assert.deepEqual(surroundingsAt(now, "Europe/Madrid"), { time: "night", season: "spring" });
  assert.deepEqual(surroundingsAt(now, "Australia/Sydney"), { time: "afternoon", season: "fall" });
  assert.deepEqual(surroundingsAt(now, "Not/AZone"), { time: "night", season: "spring" });
});
