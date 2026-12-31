// A feed cursor as an opaque string for URLs and API calls. Decoding is strict:
// the string comes from the browser, so it is untrusted. A forged cursor only
// moves the window; who you may see is decided by the database (feed_sessions).
import { z } from "zod";

import type { FeedCursor } from "./friend-feed";

const cursorSchema = z.strictObject({
  date: z.iso.date(),
  localTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
  kind: z.enum(["started", "session", "finished"]),
  ownerId: z.string().max(64),
  id: z.string().min(1).max(300),
});

/** The cursor as URL-safe base64 JSON. */
export function encodeFeedCursor(cursor: FeedCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

/** The cursor in this string, or null if it isn't a valid one. */
export function decodeFeedCursor(value: unknown): FeedCursor | null {
  if (typeof value !== "string" || !value || value.length > 600) return null;
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(Buffer.from(value, "base64url").toString()));
    return parsed.success ? { ...parsed.data, localTime: parsed.data.localTime ?? null } : null;
  } catch {
    return null;
  }
}
