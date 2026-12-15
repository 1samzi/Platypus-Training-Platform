const TZ = "America/Edmonton";

export function formatDate(iso: string | null | undefined) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeZone: TZ }).format(new Date(iso));
}

export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: TZ }).format(new Date(iso));
}

/** A YYYY-MM-DD date picked in the UI means end of that day in Calgary. */
export function endOfCalgaryDay(date: string): string {
  // Find Calgary's UTC offset on that date (handles DST), then 23:59:59 local.
  const probe = new Date(`${date}T12:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" }).formatToParts(probe);
  const offset = parts.find((p) => p.type === "timeZoneName")?.value.replace("GMT", "") || "-07:00";
  return new Date(`${date}T23:59:59${offset}`).toISOString();
}
