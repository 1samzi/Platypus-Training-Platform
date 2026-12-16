import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { DailyCard, Resource, Shelf } from "@/lib/library";

const RESOURCE_COLUMNS =
  "id, shelf_id, format, title, author, url, takeaway, exercise, purpose, next_action, minutes, audience, rights, source, status, updated_at";

/** Shelves and the resources this reader may see (RLS: published + audience for learners). */
export async function getLibrary(opts: { publishedOnly: boolean }) {
  const supabase = await createClient();
  let query = supabase.from("resources").select(RESOURCE_COLUMNS).order("title");
  if (opts.publishedOnly) query = query.eq("status", "published");
  const [shelves, resources] = await Promise.all([
    supabase.from("library_shelves").select("id, name, position").order("position").order("name"),
    query,
  ]);
  return {
    shelves: (shelves.data ?? []) as Shelf[],
    resources: (resources.data ?? []) as Resource[],
    error: shelves.error ?? resources.error,
  };
}

export async function getResource(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("resources").select(RESOURCE_COLUMNS).eq("id", id).maybeSingle();
  return data as Resource | null;
}

/** The caller's saved items (bookmarks are owner-only under RLS). */
export async function getMySaved(): Promise<Set<string>> {
  const supabase = await createClient();
  const { data } = await supabase.from("bookmarks").select("resource_id");
  return new Set((data ?? []).map((b) => b.resource_id as string));
}

/** Today's card for the signed-in learner, or null (missing cards are hidden). */
export async function getDailyCard(): Promise<DailyCard | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("daily_card");
  if (error) return null;
  return (data as DailyCard | null) ?? null;
}

export async function getShowVerse(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.from("member_preferences").select("show_verse").maybeSingle();
  return data?.show_verse ?? true;
}
