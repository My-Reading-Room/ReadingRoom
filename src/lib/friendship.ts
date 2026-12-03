/** UI-side defense in depth. Database friendship/RLS checks are authoritative. */
export function isAcceptedFriend(viewer: string, owner: string, acceptedIds: readonly string[]) {
  return viewer === owner || acceptedIds.includes(owner);
}

export function visibleFriendIds<T extends {other_id: string;state: string}>(rows: T[]): string[] {
  return rows.filter((r) => r.state === "accepted").map((r) => r.other_id);
}
