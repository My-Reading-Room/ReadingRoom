import "server-only";

import { createClient } from "@supabase/supabase-js";

import {
  CATALOG_FIELDS,
  hasEditionIds,
  type CatalogIds,
  type CatalogValues,
} from "@/lib/book-write";
import type { AppDatabase } from "@/types/app-database";
import { serverEnv } from "@/utils/server-env";

import { supabaseUrl } from "./env";

/**
 * The only code that writes the shared catalog (#19, docs/CATALOG_SPLIT.md
 * section 3). It uses the Supabase secret key, which bypasses row-level
 * security, so it does exactly two things: resolve an edition through
 * catalog_resolve_edition(), and read an edition's catalog values. The only
 * other code that may use the secret key is account deletion (account-admin.ts).
 */
function catalogClient() {
  const key = serverEnv.supabaseSecretKey();
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not configured.");
  return createClient<AppDatabase>(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Provider fields catalog_resolve_edition accepts (a CatalogBook's bibliographic fields). */
export type ProviderMeta = Partial<CatalogValues>;

async function resolve(ids: CatalogIds, meta: Partial<CatalogValues>): Promise<string> {
  const { data, error } = await catalogClient().rpc("catalog_resolve_edition", {
    p_ids: ids,
    p_meta: meta,
  });
  if (error || !data) throw new Error("Could not save this book's catalog edition.");
  return data;
}

/**
 * The shared edition for these identifiers, created if new. `meta` may ONLY be
 * data this server fetched from a provider by these same identifiers; with
 * anything else, pass null and keep the reader's values as overrides.
 */
export function resolveEdition(ids: CatalogIds, meta: ProviderMeta | null): Promise<string> {
  if (!hasEditionIds(ids)) throw new Error("resolveEdition needs an ISBN, Open Library or Google id.");
  return resolve(ids, meta ?? {});
}

/**
 * A new printing of a shared Open Library work, for a book added from a work
 * search result (no specific edition chosen). The edition has no identifiers of
 * its own, so nobody is matched to it; `meta` must be fetched by `workKey`.
 */
export function resolveWorkEdition(workKey: string, meta: ProviderMeta): Promise<string> {
  return resolve({ openlibrary_work: workKey }, meta);
}

/**
 * A new edition only this reader's book will point to: no identifiers, so no
 * other reader can ever be matched to it. Reader-typed text is safe here.
 */
export function createPrivateEdition(meta: Partial<CatalogValues>): Promise<string> {
  return resolve({}, meta);
}

/** Catalog values (no overrides) for editions, by id, named as in library_books. */
export async function catalogValues(editionIds: string[]): Promise<Map<string, CatalogValues>> {
  const ids = [...new Set(editionIds)];
  if (!ids.length) return new Map();
  const { data, error } = await catalogClient()
    .from("editions")
    .select(
      "id,title,author,asin,publisher,published_year,edition_year,page_count,height_mm,thickness_mm,cover_url,binding,works(title,description,original_published_year,series_name,series_number,series_total,series_total_source,series_source_url)",
    )
    .in("id", ids);
  if (error) throw new Error("Could not read catalog editions.");
  return new Map(
    (data ?? []).map((row) => {
      const { works: work, ...edition } = row;
      const values = { ...work, ...edition, title: edition.title ?? work?.title ?? null };
      return [
        row.id,
        Object.fromEntries(CATALOG_FIELDS.map((f) => [f, values[f as keyof typeof values] ?? null])) as CatalogValues,
      ];
    }),
  );
}
