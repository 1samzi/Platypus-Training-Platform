"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AuthorizationError, assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";
import { ResourceInput, formObject } from "@/lib/library-schemas";

export type ActionState = { ok: boolean; message: string } | null;
const FORBIDDEN = { ok: false, message: "You do not have permission to do that." } as const;
const Id = z.string().uuid();
const KEYS = [
  "title", "shelf_id", "format", "author", "url", "minutes", "audience",
  "takeaway", "exercise", "purpose", "next_action", "rights", "source", "status",
] as const;

async function admin() {
  try {
    return await assertAdmin();
  } catch (e) {
    if (e instanceof AuthorizationError) return null;
    throw e;
  }
}

export async function saveResource(id: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await admin();
  if (!me) return FORBIDDEN;
  if (id && !Id.safeParse(id).success) return { ok: false, message: "Invalid item." };
  const parsed = ResourceInput.safeParse(formObject(formData, KEYS));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("resources").update(parsed.data).eq("id", id);
    if (error) return { ok: false, message: friendlyDbError(error) };
    revalidatePath("/admin/library");
    revalidatePath(`/admin/library/${id}`);
    return { ok: true, message: parsed.data.status === "published" ? "Saved and visible to learners." : "Saved." };
  }
  const { data, error } = await supabase
    .from("resources")
    .insert({ ...parsed.data, org_id: me.org_id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: friendlyDbError(error) };
  redirect(`/admin/library/${data.id}?created=1`);
}

export async function deleteResource(id: string) {
  if (!(await admin()) || !Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("resources").delete().eq("id", id);
  revalidatePath("/admin/library");
  redirect("/admin/library?deleted=1");
}

const ShelfName = z.string().trim().min(1, "Name the shelf.").max(60, "Keep shelf names under 60 characters.");

export async function createShelf(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await admin();
  if (!me) return FORBIDDEN;
  const name = ShelfName.safeParse(formData.get("name"));
  if (!name.success) return { ok: false, message: name.error.issues[0]!.message };
  const supabase = await createClient();
  const { count } = await supabase.from("library_shelves").select("id", { count: "exact", head: true });
  const { error } = await supabase.from("library_shelves").insert({ org_id: me.org_id, name: name.data, position: count ?? 0 });
  if (error) return { ok: false, message: error.code === "23505" ? "A shelf with that name already exists." : friendlyDbError(error) };
  revalidatePath("/admin/library");
  return { ok: true, message: `Shelf “${name.data}” added.` };
}

export async function renameShelf(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const name = ShelfName.safeParse(formData.get("name"));
  if (!Id.safeParse(id).success || !name.success) return { ok: false, message: name.success ? "Invalid shelf." : name.error.issues[0]!.message };
  const supabase = await createClient();
  const { error } = await supabase.from("library_shelves").update({ name: name.data }).eq("id", id);
  if (error) return { ok: false, message: error.code === "23505" ? "A shelf with that name already exists." : friendlyDbError(error) };
  revalidatePath("/admin/library");
  return { ok: true, message: "Renamed." };
}

export async function deleteShelf(id: string, _prev: ActionState): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  if (!Id.safeParse(id).success) return { ok: false, message: "Invalid shelf." };
  const supabase = await createClient();
  const { error } = await supabase.from("library_shelves").delete().eq("id", id);
  // Foreign key: shelves holding items cannot be removed.
  if (error) return { ok: false, message: error.code === "23503" ? "Move or delete the items on this shelf first." : friendlyDbError(error) };
  revalidatePath("/admin/library");
  return { ok: true, message: "Shelf removed." };
}
