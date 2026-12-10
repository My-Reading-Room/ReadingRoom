// Book reviews (Cy's PR #51, reworked): text, a spoiler flag and who can see
// it. The rating is the book's own, never a second one on the review.

export type ReviewVisibility = "private" | "friends";

export type ReviewInput = { body: string; visibility: ReviewVisibility; spoiler: boolean };

export const REVIEW_MAX = 8000;

export const REVIEW_VISIBILITY_LABELS: Record<ReviewVisibility, string> = {
  private: "Only me",
  friends: "My friends",
};

/** Validate a submitted review. `optional` allows a blank body (no review). */
export function parseReview(
  fields: { body: unknown; visibility: unknown; spoiler: unknown },
  { optional = false } = {},
): { review: ReviewInput | null } | { error: string } {
  const body = typeof fields.body === "string" ? fields.body.trim() : "";
  if (!body) return optional ? { review: null } : { error: "Write something for your review." };
  if (body.length > REVIEW_MAX)
    return { error: `Reviews can be up to ${REVIEW_MAX.toLocaleString("en-US")} characters.` };
  const visibility = fields.visibility ?? "private";
  if (visibility !== "private" && visibility !== "friends")
    return { error: "Choose who can see your review." };
  return {
    review: { body, visibility, spoiler: fields.spoiler === true || fields.spoiler === "on" },
  };
}
