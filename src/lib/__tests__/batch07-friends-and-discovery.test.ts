import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";

import { rankFriendBooks } from "@/lib/friend-recommendations";
import { isAcceptedFriend, visibleFriendIds } from "@/lib/friendship";
import { friendActivityFeed } from "@/lib/friend-feed";
import { buildFriendComparison } from "@/lib/friend-comparison";

const alice = "aaaaaaaa-0000-4000-8000-000000000001";
const bob = "bbbbbbbb-0000-4000-8000-000000000002";
const cara = "cccccccc-0000-4000-8000-000000000003";

test("Only explicit accepted friendships authorize client-side rendering", () => {
  assert.deepEqual(visibleFriendIds([
    { other_id: bob, state: "pending" },
    { other_id: cara, state: "accepted" },
    { other_id: "unknown", state: "blocked" },
  ]), [cara]);
  assert.equal(isAcceptedFriend(alice, bob, []), false);
  assert.equal(isAcceptedFriend(alice, bob, [bob]), true);
  assert.equal(isAcceptedFriend(alice, alice, []), true);
});

test("A pending, blocked, or archival share cannot leak another reader's feed", () => {
  const books = [
    { id: "a", user_id: alice, title: "Mine", status: "reading", started_on: "2026-11-01" },
    { id: "b", user_id: bob, title: "Private Book", status: "reading", started_on: "2026-11-01" },
  ];
  const base = { viewerId: alice, books, today: "2026-12-02", profiles: [] };
  const pending = friendActivityFeed({ ...base, acceptedFriendIds: [] });
  assert.equal(pending.fullShareCount, 0);
  assert.ok(!JSON.stringify(pending).includes("Private Book"));
  const accepted = friendActivityFeed({ ...base, acceptedFriendIds: [bob] });
  assert.equal(accepted.fullShareCount, 1);
  assert.ok(JSON.stringify(accepted).includes("Private Book"));
});

test("Friend comparison also denies absent acceptance before processing raw data", () => {
  const data = { viewerId: alice, friendId: bob, acceptedFriendIds: [],
    books: [{id: "private", user_id: bob, title:"Hidden library"}],
  };
  assert.deepEqual(buildFriendComparison(data), { access: "none" });
});

test("Friend recommendations exclude owned titles, poor ratings and duplicate editions", () => {
  const sample = [
    { user_id: bob, title: "Dune", author: "Frank Herbert", rating: 4.5, favorite: false },
    { user_id: bob, title: "DUNE", author: "Frank Herbert", rating: 5, favorite: true },
    { user_id: cara, title: "dune", author: "Frank Herbert", rating: 4.75, favorite: false },
    { user_id: bob, title: "Not liked", author: "Someone", rating: 2.5, favorite: false },
    { user_id: bob, title: "My TBR", author: "Another", rating: 5, favorite: true },
  ];
  const result = rankFriendBooks(sample,[{title:"My TBR",author:"Another"}]);
  assert.equal(result.length, 1);
  assert.equal(result[0].friends, 2);
  assert.equal(result[0].averageRating, 4.875);
});

test("Mutual-friendship migration denies legacy grants and restores secured feed predicates", () => {
  const sql = readFileSync("supabase/migrations/20261202020000_mutual_friendships_private_profiles.sql","utf8");
  assert.match(sql,/create table public\.friendships\s*\(/);
  assert.match(sql,/-- Old one-way share codes cannot create\/restore profile access/);
  assert.match(sql,/revoke all on function public\.redeem_profile_share_invite/);
  assert.match(sql,/revoke all on public\.profile_shares/);
  assert.match(sql,/f\.state\s*=\s*'accepted'/);
  assert.match(sql,/p_owner\s*=\s*auth\.uid\(\) or public\.are_friends\(p_owner\)/);
  assert.match(sql,/not public\.are_friends\(friend\)/);
  assert.doesNotMatch(sql,/insert into public\.friendships\s*\([^)]*\)\s*select[^;]*profile_shares/is);
});
