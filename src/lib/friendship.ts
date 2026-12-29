/** A row of my_friendships(): one of the signed-in reader's relationships. */
export type FriendRow = {
  other_id: string;
  display_name: string;
  /** Their chosen animal, or null for initials (profiles.avatar). */
  avatar: string | null;
  state: "pending" | "accepted" | "declined" | "blocked";
  requested_by: string;
  blocked_by: string | null;
  created_at: string;
};

/** Ids of accepted friends. The database's RLS is the real boundary; this keeps the UI in step. */
export function acceptedFriendIds(rows: readonly FriendRow[]): string[] {
  return rows.filter((r) => r.state === "accepted").map((r) => r.other_id);
}
