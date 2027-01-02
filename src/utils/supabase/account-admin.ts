import "server-only";

import { createClient } from "@supabase/supabase-js";

import { serverEnv } from "@/utils/server-env";

import { supabaseUrl } from "./env";

/**
 * Permanently deletes a reader's account (#16). Besides the catalog writer
 * (catalog.ts), this is the only code that uses the Supabase secret key, and
 * it does one thing. The caller must have checked the reader's password first.
 * Every table that refers to the account cascades (supabase/tests/21).
 */
export async function deleteAuthUser(userId: string): Promise<boolean> {
  const key = serverEnv.supabaseSecretKey();
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not configured.");
  const admin = createClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await admin.auth.admin.deleteUser(userId);
  return !error;
}
