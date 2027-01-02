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

/** One of your friend codes that can still be used (my_friend_invites). */
export type OpenFriendCode = { id: string; invite_code: string; expires_at: string };
/** A request you sent by email that is still waiting (my_sent_friend_email_requests). */
export type SentEmailRequest = { id: string; email: string; expires_at: string };
/** A request someone sent to your confirmed email (my_incoming_friend_email_requests). */
export type IncomingEmailRequest = {
  id: string;
  requester_id: string;
  display_name: string;
  avatar: string | null;
};

/** Ids of accepted friends. The database's RLS is the real boundary; this keeps the UI in step. */
export function acceptedFriendIds(rows: readonly FriendRow[]): string[] {
  return rows.filter((r) => r.state === "accepted").map((r) => r.other_id);
}
