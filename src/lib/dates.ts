// Calgary dates and times. Alberta stopped changing clocks on 1 November 2026 and now
// stays on UTC-6 all year (IANA tzdata 2026c). Older runtimes (and their built-in ICU
// data) still apply Mountain Standard Time (UTC-7) in winter, so after the switch we use
// a fixed UTC-6 zone instead of trusting the runtime. The database (tzdata 2026c) agrees.
const TZ = "America/Edmonton";
/** The moment clocks would have fallen back: 1 Nov 2026, 02:00 MDT = 08:00 UTC. */
export const ALBERTA_PERMANENT_UTC6 = Date.UTC(2026, 10, 1, 8, 0, 0);
const FIXED_UTC6 = "Etc/GMT+6"; // POSIX sign: Etc/GMT+6 is UTC-6

/** IANA zone to format a given instant in Calgary time. */
export function calgaryZone(at: Date): string {
  return at.getTime() >= ALBERTA_PERMANENT_UTC6 ? FIXED_UTC6 : TZ;
}

function fmt(iso: string | Date, opts: Intl.DateTimeFormatOptions) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-CA", { ...opts, timeZone: calgaryZone(d) }).format(d);
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return "";
  return fmt(iso, { dateStyle: "medium" });
}

export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "";
  return fmt(iso, { dateStyle: "medium", timeStyle: "short" });
}

/** Calgary calendar date of an instant, as YYYY-MM-DD. */
export function calgaryDate(at: Date = new Date()): string {
  return fmt(at, { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** Calgary's UTC offset (e.g. "-06:00") at an instant. */
function offsetAt(at: Date): string {
  if (at.getTime() >= ALBERTA_PERMANENT_UTC6) return "-06:00";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" }).formatToParts(at);
  return parts.find((p) => p.type === "timeZoneName")?.value.replace("GMT", "") || "-07:00";
}

/** A YYYY-MM-DD date picked in the UI means end of that day in Calgary. */
export function endOfCalgaryDay(date: string): string {
  // Probe the offset at local noon (safely inside the day, away from any change).
  const offset = offsetAt(new Date(`${date}T18:00:00Z`));
  return new Date(`${date}T23:59:59${offset}`).toISOString();
}
