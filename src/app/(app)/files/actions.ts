"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";
import { claimedMime, type FileKind } from "@/lib/files";
import { finalizeUpload, removeObjects, signedUploadUrl, visibleFile } from "@/lib/files.server";

const Id = z.string().uuid();
const Meta = z.object({
  name: z.string().trim().min(1).max(200),
  type: z.string().max(100),
  size: z.number().int().positive(),
  caption: z.string().trim().max(300).optional(),
});
type Meta = z.input<typeof Meta>;

export type StartResult = { ok: true; id: string; url: string } | { ok: false; message: string };
export type UploadedFile = { id: string; kind: FileKind; filename: string; caption: string; mime: string; size: number };
export type FinishResult = { ok: true; file: UploadedFile } | { ok: false; message: string };

async function member() {
  const s = await getSession();
  if (!s?.member || s.expired) return null;
  if (s.member.role === "admin" && s.aal !== "aal2") return null;
  return s.member;
}

async function start(rpc: "begin_lesson_file" | "begin_evidence_photo", args: Record<string, unknown>): Promise<StartResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(rpc, args);
  if (error || !data) return { ok: false, message: friendlyDbError(error, "Could not start the upload. Try again.") };
  const { id, path } = data as { id: string; path: string };
  const url = await signedUploadUrl(path);
  if (!url) return { ok: false, message: "Could not start the upload. Try again." };
  return { ok: true, id, url };
}

export async function startLessonUpload(lessonId: string, meta: Meta): Promise<StartResult> {
  const me = await member();
  const m = Meta.safeParse(meta);
  if (!me || me.role !== "admin" || !Id.safeParse(lessonId).success) return { ok: false, message: "You do not have permission to do that." };
  if (!m.success) return { ok: false, message: "Check the file and caption." };
  return start("begin_lesson_file", {
    p_lesson_id: lessonId,
    p_filename: m.data.name,
    p_mime: claimedMime(m.data.name, m.data.type),
    p_size: m.data.size,
    p_caption: m.data.caption ?? "",
  });
}

export async function startEvidenceUpload(requirementId: string, meta: Meta): Promise<StartResult> {
  const me = await member();
  const m = Meta.safeParse(meta);
  if (!me || me.role === "admin" || !Id.safeParse(requirementId).success) return { ok: false, message: "You do not have permission to do that." };
  if (!m.success) return { ok: false, message: "Check the photo and try again." };
  return start("begin_evidence_photo", {
    p_requirement_id: requirementId,
    p_filename: m.data.name,
    p_mime: claimedMime(m.data.name, m.data.type),
    p_size: m.data.size,
  });
}

/** Called after the browser finished sending the bytes: checks them and marks the file ready. */
export async function finishUpload(fileId: string): Promise<FinishResult> {
  const me = await member();
  if (!me || !Id.safeParse(fileId).success) return { ok: false, message: "You do not have permission to do that." };
  const row = await visibleFile(fileId);
  if (!row || row.membership_id !== me.id) return { ok: false, message: "That upload could not be found." };
  const res = await finalizeUpload(row);
  if (!res.ok) return res;
  if (row.kind === "lesson_material") revalidatePath("/admin/courses", "layout");
  const f = res.file;
  return { ok: true, file: { id: f.id, kind: f.kind, filename: f.filename, caption: f.caption, mime: f.mime, size: f.size_bytes } };
}

export async function removeFile(fileId: string): Promise<{ ok: boolean; message?: string }> {
  const me = await member();
  if (!me || !Id.safeParse(fileId).success) return { ok: false, message: "You do not have permission to do that." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_file", { p_file_id: fileId });
  if (error) return { ok: false, message: friendlyDbError(error, "Could not remove the file. Try again.") };
  await removeObjects([data as string | null]);
  if (me.role === "admin") revalidatePath("/admin/courses", "layout");
  return { ok: true };
}
