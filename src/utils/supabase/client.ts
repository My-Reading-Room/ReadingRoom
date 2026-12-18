import { createBrowserClient } from "@supabase/ssr";

import type { AppDatabase } from "@/types/app-database";

import { supabasePublishableKey, supabaseUrl } from "./env";

/**
 * Supabase client for Client Components. createBrowserClient returns a
 * singleton in the browser, so calling this repeatedly is cheap.
 * Prefer the useSupabase() hook inside components.
 */
export function createClient() {
  return createBrowserClient<AppDatabase>(supabaseUrl, supabasePublishableKey);
}
