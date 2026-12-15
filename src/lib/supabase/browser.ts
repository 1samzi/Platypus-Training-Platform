import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";
import { persistOptions, rememberUntil, REMEMBER_COOKIE } from "@/lib/session-persistence";

/** Browser client that keeps auth cookies' lifetime in line with "remember this device". */
export function createClient() {
  return createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabaseKey, {
    cookies: {
      getAll() {
        return parseCookieHeader(document.cookie);
      },
      setAll(cookiesToSet) {
        const current = parseCookieHeader(document.cookie).find((c) => c.name === REMEMBER_COOKIE)?.value;
        const until = rememberUntil(current);
        for (const { name, value, options } of cookiesToSet) {
          document.cookie = serializeCookieHeader(name, value, persistOptions(options, until));
        }
      },
    },
  });
}
