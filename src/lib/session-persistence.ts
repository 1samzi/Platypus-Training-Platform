/**
 * "Remember this device" support (DECISIONS.md D-012).
 *
 * A remembered sign-in keeps the auth cookies for up to 30 days; otherwise they are
 * browser-session cookies. The database independently caps session age
 * (see sessionIsTooOld), so editing this cookie cannot extend access past 30 days.
 */
export const REMEMBER_COOKIE = "pa_remember";
export const REMEMBER_DAYS = 30;
export const REMEMBER_MS = REMEMBER_DAYS * 24 * 60 * 60 * 1000;
/** Maximum age of a session that was not remembered. */
export const UNREMEMBERED_MAX_MS = 12 * 60 * 60 * 1000;

type CookieOptions = { maxAge?: number; expires?: Date; [key: string]: unknown };

/** Parses the remember cookie: returns its expiry time in ms, or null if absent/expired/invalid. */
export function rememberUntil(value: string | undefined, now = Date.now()): number | null {
  if (!value || !/^\d{10,16}$/.test(value)) return null;
  const until = Number(value);
  if (until <= now || until > now + REMEMBER_MS + 60_000) return null;
  return until;
}

/** Adjusts Supabase auth cookie options to the chosen persistence. */
export function persistOptions<T extends CookieOptions>(options: T, until: number | null, now = Date.now()): T {
  const next = { ...options };
  if (options.maxAge === 0) return next; // deletions stay deletions
  delete next.expires;
  if (until) {
    next.maxAge = Math.max(1, Math.floor((until - now) / 1000));
  } else {
    delete next.maxAge; // session cookie: cleared when the browser closes
  }
  return next;
}

/** Server-side cap, independent of cookies. */
export function sessionIsTooOld(startedAt: Date, remembered: boolean, now = Date.now()): boolean {
  const age = now - startedAt.getTime();
  return age > (remembered ? REMEMBER_MS : UNREMEMBERED_MAX_MS);
}

// Readable by the browser client (it must match auth cookie lifetimes); it holds no secret,
// and the server-side age cap makes tampering pointless.
export function rememberCookieOptions(until: number, secure: boolean) {
  return {
    httpOnly: false,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: Math.max(1, Math.floor((until - Date.now()) / 1000)),
  };
}
