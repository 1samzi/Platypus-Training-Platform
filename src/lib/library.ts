// Library helpers shared by pages and tests. Filtering happens in memory: an org's
// library is small, and RLS has already limited rows to what the reader may see.

export const FORMATS = ["book", "video", "link", "script", "guide"] as const;
export type ResourceFormat = (typeof FORMATS)[number];
export const AUDIENCES = ["everyone", "sales", "tech"] as const;
export type Audience = (typeof AUDIENCES)[number];
export const RIGHTS = ["pending", "owned", "licensed", "link_only"] as const;
export type Rights = (typeof RIGHTS)[number];
export const CONTENT_STATUSES = ["draft", "published", "archived"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];
export const DURATIONS = ["short", "medium", "long"] as const;
export type Duration = (typeof DURATIONS)[number];

export const FORMAT_LABEL: Record<ResourceFormat, string> = {
  book: "Book",
  video: "Video",
  link: "Article or link",
  script: "Script",
  guide: "Field guide",
};
export const AUDIENCE_LABEL: Record<Audience, string> = { everyone: "Everyone", sales: "Sales reps", tech: "Technicians" };
export const RIGHTS_LABEL: Record<Rights, string> = {
  pending: "Rights not confirmed",
  owned: "Company-owned",
  licensed: "Licensed",
  link_only: "Link to the official source",
};
export const DURATION_LABEL: Record<Duration, string> = { short: "Under 10 min", medium: "10–30 min", long: "Over 30 min" };

export type Resource = {
  id: string;
  shelf_id: string;
  format: ResourceFormat;
  title: string;
  author: string;
  url: string | null;
  takeaway: string;
  exercise: string;
  purpose: string;
  next_action: string;
  minutes: number | null;
  audience: Audience;
  rights: Rights;
  source: string;
  status: ContentStatus;
  updated_at: string;
};

export type Shelf = { id: string; name: string; position: number };

export function durationOf(minutes: number | null): Duration | null {
  if (minutes == null) return null;
  if (minutes < 10) return "short";
  if (minutes <= 30) return "medium";
  return "long";
}

export type LibraryFilters = {
  q: string;
  shelf: string | null;
  format: ResourceFormat | null;
  duration: Duration | null;
  saved: boolean;
};

const pick = <T extends string>(list: readonly T[], v: unknown): T | null =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : null;

export function parseLibraryFilters(sp: Record<string, string | string[] | undefined>): LibraryFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]);
  const q = (one("q") ?? "").toString().trim().slice(0, 100);
  const shelf = one("shelf");
  return {
    q,
    shelf: typeof shelf === "string" && /^[0-9a-f-]{36}$/i.test(shelf) ? shelf : null,
    format: pick(FORMATS, one("format")),
    duration: pick(DURATIONS, one("duration")),
    saved: one("saved") === "1",
  };
}

export function hasFilters(f: LibraryFilters) {
  return Boolean(f.q || f.shelf || f.format || f.duration || f.saved);
}

/** Case- and accent-insensitive search over the visible text of a resource. */
function fold(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function filterResources<T extends Resource>(items: T[], f: LibraryFilters, saved: Set<string>): T[] {
  const words = fold(f.q).split(/\s+/).filter(Boolean);
  return items.filter((r) => {
    if (f.shelf && r.shelf_id !== f.shelf) return false;
    if (f.format && r.format !== f.format) return false;
    if (f.duration && durationOf(r.minutes) !== f.duration) return false;
    if (f.saved && !saved.has(r.id)) return false;
    if (words.length) {
      const hay = fold([r.title, r.author, r.takeaway, r.exercise, r.purpose, FORMAT_LABEL[r.format]].join(" "));
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

/** Builds a /library URL keeping the other filters. */
export function libraryHref(f: LibraryFilters, change: Partial<LibraryFilters>) {
  const n = { ...f, ...change };
  const p = new URLSearchParams();
  if (n.q) p.set("q", n.q);
  if (n.shelf) p.set("shelf", n.shelf);
  if (n.format) p.set("format", n.format);
  if (n.duration) p.set("duration", n.duration);
  if (n.saved) p.set("saved", "1");
  const s = p.toString();
  return s ? `/library?${s}` : "/library";
}

export type DailyCard = {
  date: string;
  theme: string;
  quote: string;
  action: string;
  show_verse: boolean;
  verse_reference: string | null;
  verse_text: string | null;
  translation: string | null;
};
