import { redirect } from "next/navigation";

/** Old address: importing is a section of Add a book now. */
export default function OldImportPage() {
  redirect("/books/add?section=import");
}
