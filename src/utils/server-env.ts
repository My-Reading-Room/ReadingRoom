import "server-only";

/**
 * Server-only configuration. Nothing here may be prefixed NEXT_PUBLIC_, and
 * importing this module from a Client Component fails the build.
 * Read at call time so tests and deployments can change the environment.
 */
const optional = (value: string | undefined) => value?.trim() || null;

export const serverEnv = {
  /** Optional. Raises Google Books quota for catalog fallback lookups. */
  googleBooksApiKey: () => optional(process.env.GOOGLE_BOOKS_API_KEY),
  /**
   * Optional. Hardcover API token, scoped to read:catalog:search only; makes Hardcover
   * the first catalog searched. Never log it or send it to the browser.
   */
  hardcoverToken: () => optional(process.env.HARDCOVER_SECRET),
  /** Optional. Enables series reading-order lookups (List Of Books). */
  listOfBooksApiKey: () => optional(process.env.LOB_API_KEY),
  /** Optional contact email sent to Open Library, which triples its rate limit. */
  openLibraryContact: () => optional(process.env.OPEN_LIBRARY_CONTACT),
  /**
   * Required. Supabase secret key, used only by src/utils/supabase/catalog.ts to
   * write the shared catalog (#19). It bypasses row-level security: never log it,
   * never pass it anywhere else, never prefix it NEXT_PUBLIC_.
   */
  supabaseSecretKey: () => optional(process.env.SUPABASE_SECRET_KEY),
  /**
   * Required for password reset (#36). Signs the short-lived proof that a reset
   * link was opened (src/lib/recovery-proof.ts). At least 32 random characters;
   * a different value per environment. Null (reset unavailable) if too short.
   */
  recoverySigningKey: () => {
    const key = optional(process.env.AUTH_RECOVERY_SIGNING_KEY);
    return key && key.length >= 32 ? key : null;
  },
};
