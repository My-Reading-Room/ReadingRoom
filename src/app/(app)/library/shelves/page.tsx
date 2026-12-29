import { redirect } from "next/navigation";

/** Old address: your shelves are a section of Add a book now. */
export default function OldShelvesPage() {
  redirect("/books/add?section=shelves");
}
