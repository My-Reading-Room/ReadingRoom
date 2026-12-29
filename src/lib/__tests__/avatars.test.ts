// The animal list lives in two places: the database check and src/lib/avatars.ts.
// This keeps them identical, so the picker never offers an animal the database rejects.
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";
import assert from "node:assert/strict";

import { AVATARS, avatarName, isAvatar } from "@/lib/avatars";

const migrations = new URL("../../../supabase/migrations/", import.meta.url);
const file = readdirSync(migrations).find((f) => f.endsWith("_profile_avatars.sql"));

test("the picker's animals match the database check", () => {
  assert.ok(file, "profile_avatars migration is missing");
  const sql = readFileSync(new URL(file, migrations), "utf8");
  const check = sql.match(/avatar in \(([^)]*)\)/)?.[1] ?? "";
  const inDatabase = [...check.matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(inDatabase, [...AVATARS]);
});

test("only the twelve animals count as an avatar", () => {
  assert.equal(isAvatar("owl"), true);
  assert.equal(isAvatar("dragon"), false);
  assert.equal(isAvatar(null), false);
  assert.equal(isAvatar(""), false);
  assert.equal(avatarName("hedgehog"), "Hedgehog");
});
