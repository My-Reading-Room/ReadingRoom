/** Historical chapter-based logs stay editable, but new chapter logs and
 * changes to their original chapter ranges are no longer accepted. */
export function chapterMethodAllowed(
  method: string,
  editing: { log_type: string; chapter_from: number | null; chapter_to: number | null } | null,
  chapterFrom: string,
  chapterTo: string,
): boolean {
  if (method !== "chapters") return true;
  return Boolean(
    editing &&
      editing.log_type === "chapters" &&
      Number(chapterFrom) === editing.chapter_from &&
      Number(chapterTo) === editing.chapter_to,
  );
}
