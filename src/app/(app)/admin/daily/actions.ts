"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AuthorizationError, assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";
import { DailyInput, formObject } from "@/lib/library-schemas";

export type ActionState = { ok: boolean; message: string } | null;
const FORBIDDEN = { ok: false, message: "You do not have permission to do that." } as const;
const Id = z.string().uuid();
const KEYS = [
  "local_date", "position", "theme", "quote", "action", "verse_reference", "verse_text",
  "translation", "verse_source", "verse_permission", "audience", "status",
] as const;

async function admin() {
  try {
    return await assertAdmin();
  } catch (e) {
    if (e instanceof AuthorizationError) return null;
    throw e;
  }
}

function dbMessage(error: Parameters<typeof friendlyDbError>[0]) {
  return error?.code === "23505"
    ? "Another published card is already set for that date and audience."
    : friendlyDbError(error);
}

export async function saveDaily(id: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await admin();
  if (!me) return FORBIDDEN;
  if (id && !Id.safeParse(id).success) return { ok: false, message: "Invalid card." };
  const parsed = DailyInput.safeParse(formObject(formData, KEYS));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("daily_entries").update(parsed.data).eq("id", id);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidatePath("/admin/daily");
    return { ok: true, message: "Saved." };
  }
  const { data, error } = await supabase
    .from("daily_entries")
    .insert({ ...parsed.data, org_id: me.org_id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dbMessage(error) };
  redirect(`/admin/daily/${data.id}?created=1`);
}

/** Turn one library quote on or off. An off quote is never drawn; the others keep their days. */
export async function setQuoteOn(id: string, on: boolean) {
  if (!(await admin()) || !Id.safeParse(id).success || typeof on !== "boolean") return;
  const supabase = await createClient();
  await supabase.from("daily_entries").update({ status: on ? "published" : "archived" }).eq("id", id).eq("in_library", true);
  revalidatePath("/admin/daily");
}

export async function deleteDaily(id: string) {
  if (!(await admin()) || !Id.safeParse(id).success) return;
  const supabase = await createClient();
  // Library quotes are turned off instead: removing one would reshuffle everyone's days.
  await supabase.from("daily_entries").delete().eq("id", id).eq("in_library", false);
  revalidatePath("/admin/daily");
  redirect("/admin/daily?deleted=1");
}
