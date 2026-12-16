import { describe, expect, it } from "vitest";
import { durationOf, filterResources, hasFilters, libraryHref, parseLibraryFilters, type Resource } from "@/lib/library";
import { calgaryDate, formatDateTime } from "@/lib/dates";
import { DailyInput, ResourceInput } from "@/lib/library-schemas";

const SHELF = "11111111-1111-4111-8111-111111111111";
const r = (over: Partial<Resource>): Resource => ({
  id: crypto.randomUUID(), shelf_id: SHELF, format: "book", title: "Untitled", author: "", url: null, takeaway: "",
  exercise: "", purpose: "", next_action: "", minutes: null, audience: "everyone", rights: "owned", source: "",
  status: "published", updated_at: "", ...over,
});

describe("library filters", () => {
  const items = [
    r({ title: "SPIN Selling", author: "Neil Rackham", minutes: 45 }),
    r({ title: "Doorstep opener", format: "script", minutes: 3, takeaway: "Pause after the question." }),
    r({ title: "Ladder checklist", format: "guide", minutes: 12, shelf_id: "22222222-2222-4222-8222-222222222222" }),
  ];

  it("parses only known values", () => {
    const f = parseLibraryFilters({ q: "  pause ", format: "video", duration: "forever", shelf: "x; drop", saved: "1" });
    expect(f).toEqual({ q: "pause", shelf: null, format: "video", duration: null, saved: true });
    expect(hasFilters(parseLibraryFilters({}))).toBe(false);
  });

  it("searches title, author and takeaway, ignoring case and accents", () => {
    const f = parseLibraryFilters({ q: "RACKHAM" });
    expect(filterResources(items, f, new Set()).map((x) => x.title)).toEqual(["SPIN Selling"]);
    expect(filterResources(items, parseLibraryFilters({ q: "páuse question" }), new Set()).map((x) => x.title)).toEqual(["Doorstep opener"]);
  });

  it("filters by format, length, shelf and saved", () => {
    expect(filterResources(items, parseLibraryFilters({ duration: "short" }), new Set()).map((x) => x.title)).toEqual(["Doorstep opener"]);
    expect(filterResources(items, parseLibraryFilters({ format: "guide" }), new Set())).toHaveLength(1);
    expect(filterResources(items, parseLibraryFilters({ shelf: SHELF }), new Set())).toHaveLength(2);
    expect(filterResources(items, parseLibraryFilters({ saved: "1" }), new Set([items[2]!.id])).map((x) => x.title)).toEqual(["Ladder checklist"]);
  });

  it("buckets lengths and builds links that keep other filters", () => {
    expect([durationOf(null), durationOf(9), durationOf(10), durationOf(30), durationOf(31)]).toEqual([null, "short", "medium", "medium", "long"]);
    expect(libraryHref(parseLibraryFilters({ q: "a b" }), { saved: true })).toBe("/library?q=a+b&saved=1");
    expect(libraryHref(parseLibraryFilters({}), {})).toBe("/library");
  });
});

describe("resource and daily validation", () => {
  const base = {
    title: "T", shelf_id: SHELF, format: "book", author: "", url: "", minutes: "", audience: "everyone",
    takeaway: "", exercise: "", purpose: "", next_action: "", rights: "owned", source: "", status: "published",
  };
  it("blocks publishing without confirmed rights", () => {
    expect(ResourceInput.safeParse({ ...base, rights: "pending" }).success).toBe(false);
    expect(ResourceInput.safeParse({ ...base, rights: "pending", status: "draft" }).success).toBe(true);
  });
  it("allows only https links and YouTube/Vimeo for videos", () => {
    expect(ResourceInput.safeParse({ ...base, url: "http://example.com" }).success).toBe(false);
    expect(ResourceInput.safeParse({ ...base, format: "video", url: "https://example.com/v" }).success).toBe(false);
    expect(ResourceInput.safeParse({ ...base, format: "video", url: "https://vimeo.com/123456" }).success).toBe(true);
  });
  it("requires a reference and translation with verse text", () => {
    const d = { local_date: "", position: "", theme: "", quote: "Q", action: "", verse_reference: "", verse_text: "Text",
      translation: "", verse_source: "", verse_permission: "none", audience: "everyone", status: "draft" };
    expect(DailyInput.safeParse(d).success).toBe(false);
    expect(DailyInput.safeParse({ ...d, verse_reference: "Psalm 1:1", translation: "NIV" }).success).toBe(true);
  });
});

describe("Calgary time", () => {
  it("uses UTC-6 year-round from 1 November 2026", () => {
    expect(calgaryDate(new Date("2027-01-10T05:59:59Z"))).toBe("2027-01-09");
    expect(calgaryDate(new Date("2027-01-10T06:00:00Z"))).toBe("2027-01-10");
    // Before the change, winter was UTC-7.
    expect(calgaryDate(new Date("2026-01-10T06:30:00Z"))).toBe("2026-01-09");
    expect(formatDateTime("2027-01-10T18:00:00Z")).toMatch(/12:00/);
  });
});
