import type { Json, Tables } from "@/types/database";

export type ChangeKind = "csv" | "dates" | "series" | "catalog" | "edition";
export type ChangeFields = Record<string, Json | undefined>;
export type ChangeItem = Tables<"library_change_items">;
export type ShelfEntry = { key: string; name: string; position: number | null };
export type ReviewIssue = {
  label: string;
  reason: string;
  candidates?: { id: string; label: string }[];
  inputKey?: string;
};

export function fieldDiff(before: Record<string, unknown>, proposed: ChangeFields) {
  const old: ChangeFields = {};
  const patch: ChangeFields = {};
  for (const [field, value] of Object.entries(proposed)) {
    const previous = (before[field] ?? null) as Json;
    if (JSON.stringify(previous) === JSON.stringify(value ?? null)) continue;
    old[field] = previous;
    patch[field] = value;
  }
  return { before_fields: old, after_fields: patch };
}

export const equivalentSeriesName = (value: string) =>
  value.normalize("NFKC").trim().toLocaleLowerCase("en-US");
