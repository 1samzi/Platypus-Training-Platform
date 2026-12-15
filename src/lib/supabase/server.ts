import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publicEnv } from "@/lib/env";
import { persistOptions, rememberUntil, REMEMBER_COOKIE } from "@/lib/session-persistence";

/**
 * Supabase client acting as the signed-in user. RLS applies.
 * `remember` overrides the stored preference (used at sign-in, before the cookie exists).
 */
export async function createClient(opts: { remember?: number | null } = {}) {
  const cookieStore = await cookies();
  const until = () =>
    opts.remember !== undefined ? opts.remember : rememberUntil(cookieStore.get(REMEMBER_COOKIE)?.value);
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          const u = until();
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, persistOptions(options, u));
          }
        } catch {
          // Called from a Server Component; the proxy refreshes cookies instead.
        }
      },
    },
  });
}
