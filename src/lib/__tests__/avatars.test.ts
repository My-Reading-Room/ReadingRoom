// The database accepts any short lowercase name; the app's list must fit that
// format, and saveAvatar() / isAvatar() accept only names on the list.
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";
import assert from "node:assert/strict";

import {
  AVATAR_THEMES,
  AVATARS,
  avatarName,
  INITIALS_COLORS,
  initialsColor,
  initialsValue,
  isAvatar,
} from "@/lib/avatars";

const migrations = new URL("../../../supabase/migrations/", import.meta.url);
const file = readdirSync(migrations).find((f) => f.endsWith("_profile_avatars.sql"));

test("every picture fits the database's format check, and has its picture", () => {
  assert.ok(file, "profile_avatars migration is missing");
  const sql = readFileSync(new URL(file, migrations), "utf8");
  const pattern = sql.match(/avatar ~ '([^']+)'/)?.[1];
  assert.equal(pattern, "^[a-z]{1,20}$");
  const format = new RegExp(pattern);
  const pictures = new URL("../../../public/avatars/", import.meta.url);
  for (const id of AVATARS) {
    assert.match(id, format);
    assert.ok(readFileSync(new URL(`${id}.svg`, pictures)).length > 0, `${id}.svg is missing`);
  }
  assert.equal(new Set(AVATARS).size, AVATARS.length, "no duplicates");
});

test("real pets have a theme of their own", () => {
  const pets = AVATAR_THEMES.find((theme) => theme.title === "Pets");
  assert.deepEqual([...(pets?.ids ?? [])], ["zula", "bodie", "marley", "molly", "zac", "norman"]);
});

test("every picture drawn is in a theme", () => {
  const drawn = readdirSync(new URL("../../../public/avatars/", import.meta.url));
  assert.deepEqual(drawn.sort(), AVATARS.map((id) => `${id}.svg`).sort());
});

test("initials colours save in the same column and read back", () => {
  for (const color of INITIALS_COLORS) {
    const saved = initialsValue(color);
    assert.equal(initialsColor(saved || null), color);
    assert.equal(isAvatar(saved), false);
    if (color !== "gold") assert.match(saved, /^[a-z]{1,20}$/);
  }
  assert.equal(initialsColor("owl"), "gold");
  assert.equal(initialsColor("initialspink"), "gold");
});

test("only pictures on the list count as an avatar", () => {
  assert.equal(isAvatar("owl"), true);
  assert.equal(isAvatar("zula"), true);
  assert.equal(isAvatar("dinosaur"), true);
  assert.equal(isAvatar("zeppelin"), false);
  assert.equal(isAvatar(null), false);
  assert.equal(isAvatar(""), false);
  assert.equal(avatarName("hedgehog"), "Hedgehog");
  assert.equal(avatarName("bodie"), "Bodie");
  assert.equal(avatarName("trex"), "T. rex");
  assert.equal(avatarName("librarycard"), "Library card");
  assert.equal(avatarName("seaturtle"), "Sea turtle");
});
