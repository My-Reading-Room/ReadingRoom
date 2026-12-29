import { redirect } from "next/navigation";

/** Old address: arranging is on Every book; the shelf's style is in Settings. */
export default function ShelfPage() {
  redirect("/books?view=arrange");
}
