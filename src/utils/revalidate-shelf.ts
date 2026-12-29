import "server-only";

import { revalidatePath } from "next/cache";

/**
 * The shelf lives in the (app) layout on every page, so refresh the whole
 * layout after changing anything a spine, cover or stack row shows (title,
 * author, genres, status, favourite, pages, cover, size, order or shelf style).
 */
export function revalidateShelf() {
  revalidatePath("/", "layout");
}
