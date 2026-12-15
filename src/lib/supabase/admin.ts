import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/server-env";

/**
 * Privileged client that BYPASSES row level security.
 * Use only on the server, only after the caller has been authorized, and only for
 * operations the user client cannot perform (auth admin API, invite claiming).
 */
export function createAdminClient() {
  return createClient(publicEnv.supabaseUrl, serverEnv.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
