"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AuthorizationError, assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";
import { endOfCalgaryDay } from "@/lib/dates";

export type ActionState = { ok: boolean; message: string } | null;
const Id = z.string().uuid();
const FORBIDDEN = { ok: false, message: "You do not have permission to do that." } as const;

async function admin() {
  try {
    return await assertAdmin();
  } catch (e) {
    if (e instanceof AuthorizationError) return null;
    throw e;
  }
}
const pathUrl = (id: string) => `/admin/paths/${id}`;

export async function createPath(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const title = z.string().trim().min(1, "Give the path a title.").max(120).safeParse(formData.get("title"));
  if (!title.success) return { ok: false, message: title.error.issues[0]!.message };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_path", { p_title: title.data });
  if (error || !data) return { ok: false, message: friendlyDbError(error) };
  redirect(pathUrl(data as string));
}

export async function addPathItem(versionId: string, pathId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const courseId = Id.safeParse(formData.get("courseId"));
  if (!courseId.success) return { ok: false, message: "Choose a course." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_path_item", { p_version_id: versionId, p_course_id: courseId.data });
  if (error) return { ok: false, message: error.hint === "duplicate_item" ? "That course is already in this path." : friendlyDbError(error) };
  revalidatePath(pathUrl(pathId));
  return { ok: true, message: "Course added. It requires the course before it; change that below." };
}

export async function setPathItem(itemId: string, pathId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const requires = z.array(z.string().uuid()).max(100).safeParse(formData.getAll("requires"));
  if (!Id.safeParse(itemId).success || !requires.success) return { ok: false, message: "Invalid input." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_path_item", {
    p_item_id: itemId,
    p_required: formData.get("required") === "on",
    p_requires: requires.data,
  });
  if (error) {
    return { ok: false, message: error.hint === "prereq_cycle" ? "That would make a loop: two courses waiting on each other." : friendlyDbError(error) };
  }
  revalidatePath(pathUrl(pathId));
  return { ok: true, message: "Saved." };
}

export async function movePathItem(itemId: string, direction: -1 | 1, pathId: string) {
  if (!(await admin()) || !Id.safeParse(itemId).success) return;
  const supabase = await createClient();
  await supabase.rpc("move_path_item", { p_item_id: itemId, p_direction: direction });
  revalidatePath(pathUrl(pathId));
}

export async function removePathItem(itemId: string, pathId: string) {
  if (!(await admin()) || !Id.safeParse(itemId).success) return;
  const supabase = await createClient();
  await supabase.rpc("remove_path_item", { p_item_id: itemId });
  revalidatePath(pathUrl(pathId));
}

const SettingsSchema = z.object({
  title: z.string().trim().min(1, "Give the path a title.").max(120),
  description: z.string().max(2000),
});

const XpSchema = z.union([z.literal(""), z.coerce.number().int("Use a whole number.").min(0, "XP must be 0–5000.").max(5000, "XP must be 0–5000.")]);

export async function savePathXp(pathId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  if (!Id.safeParse(pathId).success) return { ok: false, message: "Invalid path." };
  const parsed = XpSchema.safeParse(String(formData.get("xp") ?? "").trim());
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const supabase = await createClient();
  const { error } = await supabase.from("paths").update({ xp: parsed.data === "" ? null : parsed.data }).eq("id", pathId);
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidatePath(pathUrl(pathId));
  return { ok: true, message: parsed.data === "" ? "XP set to automatic." : `XP set to ${parsed.data}.` };
}

export async function savePathSettings(versionId: string, pathId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const parsed = SettingsSchema.safeParse({ title: formData.get("title"), description: formData.get("description") ?? "" });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const supabase = await createClient();
  const { error } = await supabase
    .from("path_versions")
    .update({ ...parsed.data, grants_clearance: formData.get("grantsClearance") === "on" })
    .eq("id", versionId)
    .eq("status", "draft");
  if (error) return { ok: false, message: friendlyDbError(error) };
  await supabase.from("paths").update({ title: parsed.data.title }).eq("id", pathId);
  revalidatePath(pathUrl(pathId));
  revalidatePath("/admin/paths");
  return { ok: true, message: "Path settings saved." };
}

export async function publishPath(versionId: string, pathId: string, _prev: ActionState): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const supabase = await createClient();
  const { error } = await supabase.rpc("publish_path", { p_version_id: versionId });
  if (error) return { ok: false, message: error.hint === "not_publishable" ? error.message : friendlyDbError(error) };
  revalidatePath("/admin/paths");
  redirect(`${pathUrl(pathId)}?view=assign&published=1`);
}

export async function startPathDraft(pathId: string) {
  if (!(await admin()) || !Id.safeParse(pathId).success) return;
  const supabase = await createClient();
  await supabase.rpc("start_path_draft", { p_path_id: pathId });
  redirect(pathUrl(pathId));
}

export async function setPathArchived(pathId: string, archived: boolean) {
  if (!(await admin()) || !Id.safeParse(pathId).success) return;
  const supabase = await createClient();
  await supabase.rpc("archive_path", { p_path_id: pathId, p_archived: archived });
  revalidatePath(pathUrl(pathId));
  revalidatePath("/admin/paths");
}

const AssignSchema = z.object({
  memberIds: z.array(z.string().uuid()).max(500),
  role: z.enum(["", "sales", "tech"]),
  cohortId: z.union([z.literal(""), z.string().uuid()]),
  dueDate: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid due date.")]),
});

export async function assignPath(pathId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const parsed = AssignSchema.safeParse({
    memberIds: formData.getAll("memberIds"),
    role: formData.get("role") ?? "",
    cohortId: formData.get("cohortId") ?? "",
    dueDate: formData.get("dueDate") ?? "",
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const { memberIds, role, cohortId, dueDate } = parsed.data;
  if (!memberIds.length && !role && !cohortId) return { ok: false, message: "Choose people, a role or a cohort." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assign_path", {
    p_path_id: pathId,
    p_membership_ids: memberIds,
    p_role: role || null,
    p_cohort_id: cohortId || null,
    p_due_at: dueDate ? endOfCalgaryDay(dueDate) : null,
  });
  if (error) {
    const map: Record<string, string> = {
      not_published: "Publish the path before assigning it.",
      archived: "This path is archived. Restore it before assigning.",
      invalid_due: "Choose a due date that isn’t in the past.",
    };
    return { ok: false, message: (error.hint && map[error.hint]) || friendlyDbError(error) };
  }
  const { created, skipped } = data as { created: number; skipped: number };
  revalidatePath(pathUrl(pathId));
  revalidatePath("/admin");
  return {
    ok: true,
    message: `Assigned to ${created} ${created === 1 ? "person" : "people"}.${skipped ? ` ${skipped} already had this path.` : ""}`,
  };
}
