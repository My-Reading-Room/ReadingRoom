import type { FeedEventKind } from "./friend-feed";

export type FeedEventRef = {
  eventKey: string;
  ownerId: string;
  bookId: string;
  kind: FeedEventKind | "review";
  readNumber: number;
  sessionId: string | null;
};

export function feedEventKey(kind: FeedEventKind | "review", bookId: string, readNumber: number, sessionId?: string | null): string {
  return kind === "session" ? (sessionId ? `session:${sessionId}` : "") : `${kind}:${bookId}:${readNumber}`;
}

/** Restrict custom reactions to pictographic emoji, modifiers, joiners, and variation selectors. */
export function validFeedEmoji(emoji: string): boolean {
  const value = emoji.trim();
  return value.length > 0 && value.length <= 16 && /\p{Extended_Pictographic}/u.test(value) &&
    /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Emoji_Component}\uFE0F\u200D\u20E3]+$/u.test(value);
}
