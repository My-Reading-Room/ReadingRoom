import "server-only";

import {
  configureCatalog,
  fetchCatalogBook,
  getEditions,
  searchCatalog,
  type CatalogBook,
  type CatalogRef,
} from "@/lib/catalog";
import {
  fetchHardcoverBook,
  hardcoverBookSeries,
  hardcoverEditions,
  hardcoverId,
  hardcoverSeries,
  resetHardcover,
  searchHardcover,
  type BookSeries,
  type HardcoverAuth,
  type SeriesView,
} from "@/lib/hardcover";

import { serverEnv } from "./server-env";

let configuredFor: string | null | undefined; // contact the catalog was configured with

/**
 * Configure the shared catalog client for server use (again if the contact changes) and
 * return the server-held Google Books key. All users share this server's IP, so
 * Open Library sees one client: identify it, pace it, and cache responses.
 */
export function catalogServer(): { googleKey: string } {
  const contact = serverEnv.openLibraryContact();
  if (configuredFor !== contact) {
    configureCatalog({
      userAgent: contact ? `MyReadingRoom (${contact})` : "MyReadingRoom",
      // Open Library allows 3 req/s for identified clients and 1 req/s otherwise.
      minIntervalMs: contact ? 350 : 1050,
      cacheTtlMs: 6 * 60 * 60 * 1000,
    });
    configuredFor = contact;
  }
  return { googleKey: serverEnv.googleBooksApiKey() ?? "" };
}

/** The server's Hardcover credentials, or null when no token is configured. */
function hardcover(): HardcoverAuth | null {
  const token = serverEnv.hardcoverToken();
  return token ? { token, userAgent: "MyReadingRoom (book search)" } : null;
}

/** Search Hardcover first, then Open Library and Google Books if it fails or finds nothing. */
export async function searchBooks(query: string): Promise<CatalogBook[]> {
  const auth = hardcover();
  if (auth) {
    const found = await searchHardcover(auth, query).catch(() => []);
    if (found.length) return found;
  }
  return searchCatalog(query, catalogServer().googleKey);
}

/** Printings of a search result: a Hardcover book or an Open Library work. */
export async function editionsOf(
  work: Pick<CatalogBook, "key" | "title" | "author">,
): Promise<CatalogBook[]> {
  if (hardcoverId(work.key)) {
    const auth = hardcover();
    return auth ? hardcoverEditions(auth, work.key) : [];
  }
  catalogServer();
  return getEditions({ kind: "work", ...work });
}

/** A chosen result, fetched again from its own provider by identifier only (#19). */
export async function fetchChosenBook(ref: CatalogRef): Promise<CatalogBook | null> {
  if (ref.source === "hardcover" || hardcoverId(ref.edition_key) || hardcoverId(ref.key)) {
    const auth = hardcover();
    return auth ? fetchHardcoverBook(auth, ref).catch(() => null) : null;
  }
  return fetchCatalogBook(ref, catalogServer().googleKey);
}

/** A series' books in order (from a printing's ISBN, else the series name), or null. */
export async function seriesView(lookup: {
  isbn?: string | null;
  name?: string | null;
  author?: string | null;
}): Promise<SeriesView | null> {
  const auth = hardcover();
  return auth ? hardcoverSeries(auth, lookup).catch(() => null) : null;
}

/** The series an exact printing belongs to, by ISBN, or null. */
export async function seriesForIsbn(isbn: string | null | undefined): Promise<BookSeries | null> {
  const auth = hardcover();
  return auth && isbn ? hardcoverBookSeries(auth, isbn).catch(() => null) : null;
}

/** Test helper: forget the server configuration and clear the catalog caches. */
export function resetCatalogServer(): void {
  configuredFor = undefined;
  configureCatalog(null);
  resetHardcover();
}
