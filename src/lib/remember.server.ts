import "server-only";
import { cookies } from "next/headers";
import { REMEMBER_COOKIE, REMEMBER_MS, rememberCookieOptions } from "@/lib/session-persistence";
import { serverEnv } from "@/lib/server-env";

/** Records the "remember this device" choice before sign-in. Returns the expiry (ms) or null. */
export async function applyRememberChoice(remember: boolean): Promise<number | null> {
  const store = await cookies();
  if (!remember) {
    store.delete(REMEMBER_COOKIE);
    return null;
  }
  const until = Date.now() + REMEMBER_MS;
  store.set(REMEMBER_COOKIE, String(until), rememberCookieOptions(until, serverEnv.secureCookies));
  return until;
}
