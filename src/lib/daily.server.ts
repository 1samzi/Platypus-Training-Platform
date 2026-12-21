import "server-only";
import { createClient } from "@/lib/supabase/server";
import { calgaryDate } from "@/lib/dates";
import type { Audience, ContentStatus, DailyCard } from "@/lib/library";

export type DailyEntry = {
  id: string;
  local_date: string | null;
  position: number;
  theme: string;
  quote: string;
  action: string;
  verse_reference: string;
  verse_text: string;
  translation: string;
  verse_source: string;
  verse_permission: "none" | "pending" | "granted";
  audience: Audience;
  status: ContentStatus;
  /** Part of the quote library the app draws from (D-050). */
  in_library: boolean;
};

const COLUMNS =
  "id, local_date, position, theme, quote, action, verse_reference, verse_text, translation, verse_source, verse_permission, audience, status, in_library";

export async function getDailyEntries(): Promise<{ entries: DailyEntry[]; error: unknown }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("daily_entries")
    .select(COLUMNS)
    .order("local_date", { ascending: true, nullsFirst: true })
    .order("position")
    .order("created_at");
  return { entries: (data ?? []) as DailyEntry[], error };
}

/** True once a quote library is loaded: it replaces the hand-made rotation. */
export async function hasQuoteLibrary(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.from("daily_entries").select("id").eq("in_library", true).limit(1);
  return Boolean(data?.length);
}

export async function getDailyEntry(id: string): Promise<DailyEntry | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("daily_entries").select(COLUMNS).eq("id", id).maybeSingle();
  return data as DailyEntry | null;
}

/** What a learner role sees on a date (admin only; the database checks). */
export async function previewDaily(orgId: string, role: "sales" | "tech", date: string | null): Promise<DailyCard | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("daily_preview", { p_org: orgId, p_role: role, p_date: date });
  return error ? null : ((data as DailyCard | null) ?? null);
}

/** Today's date in Calgary as YYYY-MM-DD. */
export const calgaryToday = (now = new Date()) => calgaryDate(now);
