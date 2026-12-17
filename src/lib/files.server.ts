import "server-only";
import { inflateSync } from "node:zlib";
import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { FILE_BUCKET, MB, PDF, maxBytes, pdfActiveContent, sniffMime, type FileKind } from "@/lib/files";

export type FileRow = {
  id: string;
  kind: FileKind;
  lesson_id: string | null;
  requirement_id: string | null;
  evidence_id: string | null;
  membership_id: string;
  storage_path: string;
  filename: string;
  caption: string;
  mime: string;
  size_bytes: number;
  status: "pending" | "ready" | "rejected";
  reject_reason: string | null;
  created_at: string;
};

const COLS = "id, kind, lesson_id, requirement_id, evidence_id, membership_id, storage_path, filename, caption, mime, size_bytes, status, reject_reason, created_at";

// Huge images can exhaust memory while decoding ("decompression bombs").
sharp.cache(false);
const IMAGE_OPTS = { limitInputPixels: 40_000_000, failOn: "error" as const };

/** A one-time URL the browser uploads the file to (valid for two hours, one object only). */
export async function signedUploadUrl(path: string) {
  const { data, error } = await createAdminClient().storage.from(FILE_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return null;
  return data.signedUrl;
}

/** Short-lived link to read a file. Call only after row-level security showed the row. */
export async function signedReadUrl(row: Pick<FileRow, "storage_path" | "filename" | "mime">, download: boolean) {
  const { data } = await createAdminClient()
    .storage.from(FILE_BUCKET)
    .createSignedUrl(row.storage_path, 120, download ? { download: row.filename } : undefined);
  return data?.signedUrl ?? null;
}

/** The file as the signed-in person may see it (row-level security decides). */
export async function visibleFile(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("files").select(COLS).eq("id", id).maybeSingle<FileRow>();
  return data;
}

export async function lessonFiles(lessonId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("files").select(COLS).eq("lesson_id", lessonId).neq("status", "rejected").order("created_at");
  return (data ?? []) as FileRow[];
}

export type Outcome = { ok: true; file: FileRow } | { ok: false; message: string };

async function reject(row: FileRow, reason: string): Promise<Outcome> {
  const admin = createAdminClient();
  await admin.storage.from(FILE_BUCKET).remove([row.storage_path]);
  await admin.from("files").update({ status: "rejected", reject_reason: reason }).eq("id", row.id).eq("status", "pending");
  return { ok: false, message: reason };
}

/**
 * Checks an uploaded object and marks it ready. The stored bytes decide, not the name or the
 * browser's claim: only real PDF, JPEG, PNG and WebP files pass; PDFs with scripts, launch
 * actions or attachments are refused; images are decoded and re-saved, which drops anything
 * hidden in them (and photo location data). Sign-off photos are always saved as JPEG.
 */
export async function finalizeUpload(row: FileRow): Promise<Outcome> {
  if (row.status !== "pending") return row.status === "ready" ? { ok: true, file: row } : { ok: false, message: row.reject_reason ?? "This upload was refused." };
  const admin = createAdminClient();
  const { data: blob, error } = await admin.storage.from(FILE_BUCKET).download(row.storage_path);
  if (error || !blob) return reject(row, "The upload did not arrive. Try again.");
  if (blob.size > maxBytes(row.mime) || blob.size > 10 * MB) return reject(row, "That file is too large.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const real = sniffMime(bytes);

  let out: Uint8Array = bytes;
  let mime: string = row.mime;
  if (row.kind === "evidence_photo") {
    if (!real || real === PDF) return reject(row, "Photos must be JPEG, PNG or WebP.");
    try {
      out = await sharp(bytes, IMAGE_OPTS).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    } catch {
      return reject(row, "That photo could not be read. Try a different photo.");
    }
    mime = "image/jpeg";
  } else if (real !== row.mime) {
    return reject(row, "The file’s contents do not match its type. Use a real PDF, JPEG, PNG or WebP file.");
  } else if (real === PDF) {
    const found = pdfActiveContent(bytes, (d) => inflateSync(d, { maxOutputLength: 16 * MB }));
    if (found) return reject(row, "This PDF contains scripts, attachments or actions, which are not allowed. Re-save it as a plain PDF (for example, Print → Save as PDF).");
  } else {
    try {
      const img = sharp(bytes, IMAGE_OPTS).rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true });
      out = await (real === "image/png" ? img.png() : real === "image/webp" ? img.webp({ quality: 85 }) : img.jpeg({ quality: 85, mozjpeg: true })).toBuffer();
    } catch {
      return reject(row, "That image could not be read. Try a different file.");
    }
  }

  if (out.length > maxBytes(mime)) return reject(row, "That image is too large once processed. Try a smaller image.");
  if (out !== bytes) {
    const { error: upErr } = await admin.storage.from(FILE_BUCKET).upload(row.storage_path, out, { contentType: mime, upsert: true });
    if (upErr) return reject(row, "The upload could not be saved. Try again.");
  }
  const { data: done, error: updErr } = await admin
    .from("files")
    .update({ status: "ready", ready_at: new Date().toISOString(), size_bytes: out.length, mime })
    .eq("id", row.id)
    .eq("status", "pending")
    .select(COLS)
    .maybeSingle<FileRow>();
  if (updErr || !done) return { ok: false, message: "The upload could not be saved. Try again." };
  return { ok: true, file: done };
}

/** Deletes stored objects that no record uses any more. */
export async function removeObjects(paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => !!p);
  if (list.length) await createAdminClient().storage.from(FILE_BUCKET).remove(list);
}
