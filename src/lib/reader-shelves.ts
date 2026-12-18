// The reader's own shelves ("My shelves"): named groups of their books, as
// many as they like, and a book can be on several. Pure validation.

export const SHELF_NAME_MAX = 80;
export const SHELF_DESCRIPTION_MAX = 500;
/** Most books one bulk shelf action takes (matches move_shelf_books). */
export const SHELF_BULK_MAX = 2000;

export type ShelfInput = { name: string; description: string | null };

export function parseShelf(fields: {
  name: unknown;
  description: unknown;
}): { shelf: ShelfInput } | { error: string } {
  const name = typeof fields.name === "string" ? fields.name.trim().replace(/\s+/g, " ") : "";
  if (!name) return { error: "Give the shelf a name." };
  if (name.length > SHELF_NAME_MAX)
    return { error: `Shelf names can be up to ${SHELF_NAME_MAX} characters.` };
  const description = typeof fields.description === "string" ? fields.description.trim() : "";
  if (description.length > SHELF_DESCRIPTION_MAX)
    return { error: `Descriptions can be up to ${SHELF_DESCRIPTION_MAX} characters.` };
  return { shelf: { name, description: description || null } };
}
