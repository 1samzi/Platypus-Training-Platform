"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AuthorizationError, assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";
import { LessonPayloadSchema } from "@/lib/course-schemas";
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

function builderPath(courseId: string) {
  return `/admin/courses/${courseId}`;
}

export async function createCourse(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const title = z.string().trim().min(1, "Give the course a title.").max(120).safeParse(formData.get("title"));
  if (!title.success) return { ok: false, message: title.error.issues[0]!.message };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_course", { p_title: title.data });
  if (error || !data) return { ok: false, message: friendlyDbError(error) };
  redirect(builderPath(data as string));
}

export async function addLesson(versionId: string, courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const title = z.string().trim().min(1, "Give the lesson a title.").max(120).safeParse(formData.get("title"));
  if (!Id.safeParse(versionId).success || !Id.safeParse(courseId).success) return { ok: false, message: "Invalid course." };
  if (!title.success) return { ok: false, message: title.error.issues[0]!.message };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_lesson", { p_version_id: versionId, p_title: title.data });
  if (error) return { ok: false, message: friendlyDbError(error) };
  redirect(`${builderPath(courseId)}?lesson=${data}`);
}

export async function moveLesson(lessonId: string, direction: -1 | 1, courseId: string) {
  if (!(await admin()) || !Id.safeParse(lessonId).success) return;
  const supabase = await createClient();
  await supabase.rpc("move_lesson", { p_lesson_id: lessonId, p_direction: direction });
  revalidatePath(builderPath(courseId));
}

export async function deleteLesson(lessonId: string, courseId: string) {
  if (!(await admin()) || !Id.safeParse(lessonId).success) return;
  const supabase = await createClient();
  await supabase.rpc("delete_lesson", { p_lesson_id: lessonId });
  redirect(builderPath(courseId));
}

export type SaveResult = { ok: true; updatedAt: string } | { ok: false; message: string; stale?: boolean };

export async function saveLesson(lessonId: string, payload: unknown, expectedUpdatedAt: string): Promise<SaveResult> {
  if (!(await admin())) return FORBIDDEN;
  if (!Id.safeParse(lessonId).success) return { ok: false, message: "Invalid lesson." };
  const parsed = LessonPayloadSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the lesson." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_lesson", {
    p_lesson_id: lessonId,
    p_fields: { ...parsed.data.fields, video_url: parsed.data.fields.video_url || null },
    p_questions: parsed.data.questions,
    p_expected_updated_at: expectedUpdatedAt,
  });
  if (error) {
    if (error.hint === "stale") return { ok: false, stale: true, message: "This lesson was changed in another window. Reload to get the latest version." };
    if (error.hint === "version_frozen") return { ok: false, message: "This version is published and can’t be edited. Create a new draft." };
    return { ok: false, message: friendlyDbError(error, "Couldn’t save. Check your connection; we’ll retry on your next change.") };
  }
  return { ok: true, updatedAt: data as string };
}

const SettingsSchema = z.object({
  title: z.string().trim().min(1, "Give the course a title.").max(120),
  description: z.string().max(2000),
  passMark: z.coerce.number().int().min(1, "Pass mark must be 1–100.").max(100, "Pass mark must be 1–100."),
});

export async function saveSettings(versionId: string, courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const parsed = SettingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const supabase = await createClient();
  const { error } = await supabase
    .from("course_versions")
    .update({ title: parsed.data.title, description: parsed.data.description, pass_mark: parsed.data.passMark })
    .eq("id", versionId)
    .eq("status", "draft");
  if (error) return { ok: false, message: friendlyDbError(error) };
  await supabase.from("courses").update({ title: parsed.data.title }).eq("id", courseId);
  revalidatePath(builderPath(courseId));
  revalidatePath("/admin/courses");
  return { ok: true, message: "Course settings saved." };
}


const XpSchema = z.union([z.literal(""), z.coerce.number().int("Use a whole number.").min(0, "XP must be 0–5000.").max(5000, "XP must be 0–5000.")]);

export async function saveCourseXp(courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  if (!Id.safeParse(courseId).success) return { ok: false, message: "Invalid course." };
  const parsed = XpSchema.safeParse(String(formData.get("xp") ?? "").trim());
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const supabase = await createClient();
  const { error } = await supabase.from("courses").update({ xp: parsed.data === "" ? null : parsed.data }).eq("id", courseId);
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidatePath(builderPath(courseId));
  return { ok: true, message: parsed.data === "" ? "XP set to automatic." : `XP set to ${parsed.data}.` };
}

export async function publishVersion(versionId: string, courseId: string, _prev: ActionState): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const supabase = await createClient();
  const { error } = await supabase.rpc("publish_version", { p_version_id: versionId });
  if (error) return { ok: false, message: error.hint === "not_publishable" ? error.message : friendlyDbError(error) };
  revalidatePath("/admin/courses");
  redirect(`${builderPath(courseId)}?view=assign&published=1`);
}

export async function startDraft(courseId: string) {
  if (!(await admin()) || !Id.safeParse(courseId).success) return;
  const supabase = await createClient();
  await supabase.rpc("start_draft", { p_course_id: courseId });
  redirect(builderPath(courseId));
}

export async function setArchived(courseId: string, archived: boolean) {
  if (!(await admin()) || !Id.safeParse(courseId).success) return;
  const supabase = await createClient();
  await supabase.rpc("archive_course", { p_course_id: courseId, p_archived: archived });
  revalidatePath(builderPath(courseId));
  revalidatePath("/admin/courses");
}

const AssignSchema = z.object({
  memberIds: z.array(z.string().uuid()).min(1, "Choose at least one person.").max(500),
  dueDate: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid due date.").nullable()),
});

export async function assignCourse(courseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await admin())) return FORBIDDEN;
  const parsed = AssignSchema.safeParse({ memberIds: formData.getAll("memberIds"), dueDate: formData.get("dueDate") ?? undefined });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assign_course", {
    p_course_id: courseId,
    p_membership_ids: parsed.data.memberIds,
    p_due_at: parsed.data.dueDate ? endOfCalgaryDay(parsed.data.dueDate) : null,
  });
  if (error) {
    const map: Record<string, string> = {
      not_published: "Publish the course before assigning it.",
      archived: "This course is archived. Restore it before assigning.",
      invalid_due: "Choose a due date that isn’t in the past.",
    };
    return { ok: false, message: (error.hint && map[error.hint]) || friendlyDbError(error) };
  }
  const { created, skipped } = data as { created: number; skipped: number };
  revalidatePath(builderPath(courseId));
  revalidatePath("/admin");
  return {
    ok: true,
    message: `Assigned to ${created} ${created === 1 ? "person" : "people"}.${skipped ? ` ${skipped} skipped (already assigned or not eligible).` : ""}`,
  };
}
