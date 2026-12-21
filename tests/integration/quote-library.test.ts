import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { adminSession, createMember, createOrg, service, signIn } from "./helpers";

// The quote library (RC-4, D-050). Fictional fixtures only.
let org: string;
let admin: SupabaseClient, open: SupabaseClient, hidden: SupabaseClient, tech: SupabaseClient;
const N = 12;
const quotes = Array.from({ length: N }, (_, i) => ({
  code: `LIB-T${i}`, theme: i % 2 ? "A" : "B", quote: i < 3 ? `Trust God with task ${i}.` : `Fixture quote ${i}.`,
  verse_reference: `Fixture ${i + 1}:1`, verse_text: `Fixture verse ${i}.`, translation: "FIX",
}));
type Card = { quote: string; verse_text: string | null; date: string };
const START = Date.UTC(2000, 0, 1) + 900 * N * 86_400_000; // the first day of a shuffle
const at = (i: number) => new Date(START + i * 86_400_000 + 18 * 3_600_000).toISOString();
const card = async (c: SupabaseClient, i: number) => (await c.rpc("daily_card", { p_at: at(i) })).data as Card;
const run = (c: SupabaseClient, from: number, n = N) => Promise.all(Array.from({ length: n }, (_, i) => card(c, from + i)));

beforeAll(async () => {
  org = await createOrg();
  admin = (await adminSession(org)).client;
  open = await signIn((await createMember(org, "sales")).email);
  hidden = await signIn((await createMember(org, "sales")).email);
  tech = await signIn((await createMember(org, "tech")).email);
  await hidden.rpc("set_show_verse", { p_show: false });
  await admin.from("daily_entries").insert({ org_id: org, quote: "Hand-made rotation", status: "published" });
});

describe("quote library", () => {
  it("is loaded by the server only, all or nothing, and once", async () => {
    const load = (c: SupabaseClient, q: unknown) => c.rpc("import_quote_library", { p_org: org, p_quotes: q, p_source: "Fixture" });
    expect((await load(admin, quotes)).error).not.toBeNull();
    expect((await load(service(), [...quotes, { ...quotes[0], code: "LIB-BAD", quote: "" }])).error).not.toBeNull();
    expect((await service().from("daily_entries").select("id").eq("org_id", org).eq("in_library", true)).data).toEqual([]);
    expect((await load(service(), quotes)).data).toEqual({ created: N, skipped: 0 });
    expect((await load(service(), quotes)).data).toEqual({ created: 0, skipped: N });
    const log = await service().from("audit_events").select("action, details").eq("org_id", org).eq("action", "daily.import");
    expect(log.data).toEqual([{ action: "daily.import", details: { quotes: N } }]);
  });

  it("shows every quote once before any repeats, then in a new order", async () => {
    const first = (await run(open, 0)).map((c) => c.quote);
    const second = (await run(open, N)).map((c) => c.quote);
    expect(new Set(first)).toEqual(new Set(quotes.map((q) => q.quote)));
    expect(new Set(second)).toEqual(new Set(first));
    expect(second).not.toEqual(first);
    // Everyone gets the same quote that day, with its verse.
    expect((await run(tech, 0)).map((c) => c.quote)).toEqual(first);
    expect((await card(open, 0)).verse_text).toMatch(/^Fixture verse/);
  });

  it("gives people who hide verses a quote without faith wording, changing only those days", async () => {
    const shown = await run(open, 0);
    const own = await run(hidden, 0);
    for (const [i, c] of own.entries()) {
      expect(c.quote).not.toContain("God");
      expect(c.verse_text).toBeNull();
      if (!shown[i]!.quote.includes("God")) expect(c.quote).toBe(shown[i]!.quote);
    }
  });

  it("turning a quote off changes only its own day", async () => {
    const before = await run(open, 0);
    const off = before[4]!.quote;
    await admin.from("daily_entries").update({ status: "archived" }).eq("org_id", org).eq("quote", off);
    const after = await run(open, 0);
    expect(after[4]!.quote).not.toBe(off);
    expect(after.filter((_, i) => i !== 4)).toEqual(before.filter((_, i) => i !== 4));
    await admin.from("daily_entries").update({ status: "published" }).eq("org_id", org).eq("quote", off);
    expect(await run(open, 0)).toEqual(before);
  });

  it("lets a dated card win, and falls back to the rotation if every quote is off", async () => {
    const day = (await card(open, 2)).date;
    await admin.from("daily_entries").insert({ org_id: org, local_date: day, quote: "Team day", status: "published" });
    expect((await card(open, 2)).quote).toBe("Team day");
    await admin.from("daily_entries").update({ status: "archived" }).eq("org_id", org).eq("in_library", true);
    expect((await card(open, 5)).quote).toBe("Hand-made rotation");
  });

  it("learners cannot read or change the library", async () => {
    expect((await open.from("daily_entries").select("id")).data).toEqual([]);
    await open.from("daily_entries").update({ status: "published" }).eq("org_id", org);
    expect((await service().from("daily_entries").select("id").eq("org_id", org).eq("in_library", true).eq("status", "published")).data).toEqual([]);
  });
});
