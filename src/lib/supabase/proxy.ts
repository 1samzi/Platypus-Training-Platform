import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { persistOptions, rememberUntil, REMEMBER_COOKIE } from "@/lib/session-persistence";

/**
 * Refreshes the Supabase session cookie on every request and returns whether a
 * session is present. This is an optimistic check only: pages and actions
 * re-verify the user and membership on the server (see lib/auth.ts).
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const until = rememberUntil(request.cookies.get(REMEMBER_COOKIE)?.value);
  const supabase = createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, persistOptions(options, until));
        }
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  return { response, hasSession: Boolean(data?.claims?.sub) };
}
