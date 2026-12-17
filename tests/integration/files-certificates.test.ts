import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminSession, anon, createMember, createOrg, service, signIn, uniq, URL, type TestUser } from "./helpers";

// Milestone 5: private files (lesson materials and sign-off photos) and certificates.
// Fictional fixtures only.

type FilesServer = typeof import("@/lib/files.server");
let files: FilesServer;

const BUCKET = "academy-files";
const PDF_OK = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const base = {
  objective: "", minutes: 5, body: "Fixture reading.", video_url: "", require_ack: true,
  practice_prompt: "Do the thing.", require_practice: false, required: true, require_approval: false, rubric: [] as { id: string; text: string }[],
};

let org: string;
let admin: SupabaseClient;
let adminUser: TestUser;
let rep: TestUser, repC: SupabaseClient;
let rep2: TestUser, rep2C: SupabaseClient;
let tech: TestUser, techC: SupabaseClient;
let courseId: string, versionId: string, lessonId: string;

/** Uploads bytes the way the browser does: PUT to the one-time signed URL. */
async function upload(path: string, body: Buffer, type: string) {
  const { data, error } = await service().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) throw error;
  const res = await fetch(data.signedUrl, {
    method: "PUT",
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, "content-type": type, "x-upsert": "false" },
    body: new Uint8Array(body),
  });
  return res.status;
}

async function row(id: string) {
  const { data } = await service().from("files").select("*").eq("id", id).single();
  return data;
}

async function beginLesson(client: SupabaseClient, lesson: string, name: string, mime: string, size: number) {
  return client.rpc("begin_lesson_file", { p_lesson_id: lesson, p_filename: name, p_mime: mime, p_size: size, p_caption: "" });
}

/** Admin uploads and the server checks: the full path a lesson file takes. */
async function lessonFile(lesson: string, name: string, body: Buffer, mime: string) {
  const begun = await beginLesson(admin, lesson, name, mime, body.length);
  expect(begun.error).toBeNull();
  const { id, path } = begun.data as { id: string; path: string };
  expect(await upload(path, body, mime)).toBe(200);
  return { id, path, outcome: await files.finalizeUpload(await row(id)) };
}

async function newLesson(title: string, fields: Partial<typeof base> = {}) {
  const id = (await admin.rpc("add_lesson", { p_version_id: versionId, p_title: title })).data as string;
  const { data: l } = await admin.from("lessons").select("updated_at").eq("id", id).single();
  const saved = await admin.rpc("save_lesson", { p_lesson_id: id, p_fields: { ...base, title, ...fields }, p_questions: [], p_expected_updated_at: l!.updated_at });
  expect(saved.error).toBeNull();
  return id;
}

beforeAll(async () => {
  files = await import("@/lib/files.server");
  org = await createOrg();
  const a = await adminSession(org);
  admin = a.client;
  adminUser = a.user;
  rep = await createMember(org, "sales");
  rep2 = await createMember(org, "sales");
  tech = await createMember(org, "tech");
  [repC, rep2C, techC] = await Promise.all([signIn(rep.email), signIn(rep2.email), signIn(tech.email)]);

  courseId = (await admin.rpc("create_course", { p_title: uniq("Files course") })).data as string;
  versionId = (await admin.from("course_versions").select("id").eq("course_id", courseId).single()).data!.id;
  lessonId = await newLesson("Guide lesson", { body: "" });
});

describe("lesson files", () => {
  let pdf: { id: string; path: string };

  it("only admins start uploads, with allowed types and sizes", async () => {
    expect((await beginLesson(repC, lessonId, "a.pdf", "application/pdf", 100)).error?.hint).toBe("not_found");
    expect((await beginLesson(admin, lessonId, "a.exe", "application/x-msdownload", 100)).error?.hint).toBe("file_type");
    expect((await beginLesson(admin, lessonId, "a.svg", "image/svg+xml", 100)).error?.hint).toBe("file_type");
    expect((await beginLesson(admin, lessonId, "big.pdf", "application/pdf", 10 * 1024 * 1024 + 1)).error?.hint).toBe("file_size");
    expect((await beginLesson(admin, lessonId, "big.png", "image/png", 5 * 1024 * 1024 + 1)).error?.hint).toBe("file_size");
  });

  it("accepts a real PDF and lets publishing count it as lesson content", async () => {
    const r = await lessonFile(lessonId, "Door guide.pdf", PDF_OK, "application/pdf");
    expect(r.outcome.ok).toBe(true);
    pdf = r;
    expect((await row(r.id)).status).toBe("ready");
    const { data: problems } = await admin.rpc("version_problems", { p_version_id: versionId });
    expect((problems as string[]).join(" ")).not.toContain("Guide lesson");
  });

  it("refuses files whose contents do not match their type", async () => {
    const r = await lessonFile(lessonId, "fake.pdf", Buffer.from("MZ this is a program"), "application/pdf");
    expect(r.outcome.ok).toBe(false);
    expect((await row(r.id)).status).toBe("rejected");
    const { data: gone } = await service().storage.from(BUCKET).download(r.path);
    expect(gone).toBeNull();
  });

  it("refuses PDFs with scripts, including compressed or escaped ones", async () => {
    const plain = Buffer.from("%PDF-1.4\n1 0 obj<</OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\n%%EOF");
    const escaped = Buffer.from("%PDF-1.4\n1 0 obj<</OpenAction<</S/J#61vaScript>>>>endobj\n%%EOF");
    const packed = Buffer.concat([
      Buffer.from("%PDF-1.5\n2 0 obj<</Type/ObjStm/Filter/FlateDecode>>stream\n"),
      deflateSync(Buffer.from("<</Names<</EmbeddedFiles 3 0 R>>>>")),
      Buffer.from("\nendstream\nendobj\n%%EOF"),
    ]);
    for (const body of [plain, escaped, packed]) {
      const r = await lessonFile(lessonId, "bad.pdf", body, "application/pdf");
      expect(r.outcome.ok).toBe(false);
    }
  });

  it("re-saves images, dropping hidden metadata", async () => {
    const img = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#cf3468" } })
      .withExif({ IFD0: { Copyright: "fixture-secret", Artist: "fixture" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(img).metadata()).exif).toBeDefined();
    const r = await lessonFile(lessonId, "photo.jpg", img, "image/jpeg");
    expect(r.outcome.ok).toBe(true);
    const { data: stored } = await service().storage.from(BUCKET).download(r.path);
    const meta = await sharp(Buffer.from(await stored!.arrayBuffer())).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
  });

  it("assigned learners see ready files; others, signed-out visitors and direct storage access do not", async () => {
    expect((await admin.rpc("publish_version", { p_version_id: versionId })).error).toBeNull();
    expect((await admin.rpc("assign_course", { p_course_id: courseId, p_membership_ids: [rep.membershipId], p_due_at: null })).error).toBeNull();

    const mine = await repC.from("files").select("id, status").eq("lesson_id", lessonId);
    expect(mine.data!.map((f) => f.id)).toContain(pdf.id);
    expect(mine.data!.every((f) => f.status === "ready")).toBe(true);
    expect((await techC.from("files").select("id").eq("id", pdf.id)).data).toEqual([]);
    expect((await rep2C.from("files").select("id").eq("id", pdf.id)).data).toEqual([]);
    expect((await anon().from("files").select("id").eq("id", pdf.id)).data ?? []).toEqual([]);

    // The bucket is private: no browser role can read or sign objects, even the assigned learner.
    expect((await repC.storage.from(BUCKET).download(pdf.path)).data).toBeNull();
    expect((await repC.storage.from(BUCKET).createSignedUrl(pdf.path, 60)).data).toBeNull();
    expect((await anon().storage.from(BUCKET).download(pdf.path)).data).toBeNull();
    const pub = await fetch(`${URL}/storage/v1/object/public/${BUCKET}/${pdf.path}`);
    expect(pub.status).toBeGreaterThanOrEqual(400);
  });

  it("published files are frozen; a new draft reuses them and deleting there keeps the object", async () => {
    expect((await admin.rpc("delete_file", { p_file_id: pdf.id })).error?.hint).toBe("version_frozen");
    expect((await beginLesson(admin, lessonId, "late.pdf", "application/pdf", 100)).error?.hint).toBe("version_frozen");
    expect((await repC.rpc("delete_file", { p_file_id: pdf.id })).error?.hint).toBe("not_found");

    const draft = (await admin.rpc("start_draft", { p_course_id: courseId })).data as string;
    const { data: draftLesson } = await admin.from("lessons").select("id").eq("course_version_id", draft).single();
    const { data: copies } = await admin.from("files").select("id, storage_path").eq("lesson_id", draftLesson!.id);
    const copy = copies!.find((c) => c.storage_path === pdf.path)!;
    expect(copy).toBeDefined();
    const del = await admin.rpc("delete_file", { p_file_id: copy.id });
    expect(del.error).toBeNull();
    expect(del.data).toBeNull(); // the published version still uses the object
    expect((await service().storage.from(BUCKET).download(pdf.path)).data).not.toBeNull();
  });

  it("locked courses hide their files", async () => {
    const pathId = (await admin.rpc("create_path", { p_title: uniq("Lock path") })).data as string;
    const pv = (await admin.from("path_versions").select("id").eq("path_id", pathId).single()).data!.id;
    const first = (await admin.rpc("create_course", { p_title: uniq("First") })).data as string;
    const fv = (await admin.from("course_versions").select("id").eq("course_id", first).single()).data!.id;
    const fl = (await admin.rpc("add_lesson", { p_version_id: fv, p_title: "First lesson" })).data as string;
    const { data: flu } = await admin.from("lessons").select("updated_at").eq("id", fl).single();
    await admin.rpc("save_lesson", { p_lesson_id: fl, p_fields: { ...base, title: "First lesson" }, p_questions: [], p_expected_updated_at: flu!.updated_at });
    expect((await admin.rpc("publish_version", { p_version_id: fv })).error).toBeNull();
    const a = (await admin.rpc("add_path_item", { p_version_id: pv, p_course_id: first })).data as string;
    const b = (await admin.rpc("add_path_item", { p_version_id: pv, p_course_id: courseId })).data as string;
    expect((await admin.rpc("set_path_item", { p_item_id: b, p_required: true, p_requires: [a] })).error).toBeNull();
    expect((await admin.rpc("publish_path", { p_version_id: pv })).error).toBeNull();
    expect((await admin.rpc("assign_path", { p_path_id: pathId, p_membership_ids: [rep2.membershipId], p_role: null, p_cohort_id: null, p_due_at: null })).error).toBeNull();
    expect((await rep2C.from("files").select("id").eq("id", pdf.id)).data).toEqual([]);
    // Finishing the prerequisite unlocks the course, and its files with it.
    const { data: firstReq } = await rep2C.from("requirements").select("id, enrollments!inner(course_id)").eq("enrollments.course_id", first).single();
    expect((await rep2C.rpc("update_progress", { p_requirement_id: firstReq!.id, p_acknowledge: true, p_practice_done: false, p_position_seconds: null })).error).toBeNull();
    expect((await rep2C.from("files").select("id").eq("id", pdf.id)).data).toHaveLength(1);
  });
});

describe("sign-off photos and certificates", () => {
  let signoffCourse: string;
  let pathId: string;
  let reqId: string;
  let photo: { id: string; path: string };
  let clearanceId: string;

  async function beginPhoto(client: SupabaseClient, name: string, mime: string, size: number, req = reqId) {
    return client.rpc("begin_evidence_photo", { p_requirement_id: req, p_filename: name, p_mime: mime, p_size: size });
  }

  beforeAll(async () => {
    signoffCourse = (await admin.rpc("create_course", { p_title: uniq("Sign-off course") })).data as string;
    const v = (await admin.from("course_versions").select("id").eq("course_id", signoffCourse).single()).data!.id;
    const l = (await admin.rpc("add_lesson", { p_version_id: v, p_title: "Ride-along" })).data as string;
    const { data: lu } = await admin.from("lessons").select("updated_at").eq("id", l).single();
    await admin.rpc("save_lesson", {
      p_lesson_id: l, p_fields: { ...base, title: "Ride-along", require_ack: false, require_approval: true, rubric: [{ id: "r1", text: "Was polite" }] },
      p_questions: [], p_expected_updated_at: lu!.updated_at,
    });
    expect((await admin.rpc("publish_version", { p_version_id: v })).error).toBeNull();
    pathId = (await admin.rpc("create_path", { p_title: uniq("Sales onboarding") })).data as string;
    const pv = (await admin.from("path_versions").select("id").eq("path_id", pathId).single()).data!.id;
    await admin.rpc("add_path_item", { p_version_id: pv, p_course_id: signoffCourse });
    await admin.from("path_versions").update({ grants_clearance: true }).eq("id", pv);
    expect((await admin.rpc("publish_path", { p_version_id: pv })).error).toBeNull();
    expect((await admin.rpc("assign_path", { p_path_id: pathId, p_membership_ids: [rep.membershipId], p_role: null, p_cohort_id: null, p_due_at: null })).error).toBeNull();
    const { data } = await repC.from("requirements").select("id, enrollments!inner(course_id)").eq("enrollments.course_id", signoffCourse).single();
    reqId = data!.id;
  });

  it("only the learner adds photos, and only images", async () => {
    expect((await beginPhoto(rep2C, "p.jpg", "image/jpeg", 100)).error?.hint).toBe("not_found");
    expect((await beginPhoto(admin, "p.jpg", "image/jpeg", 100)).error?.hint).toBe("not_found");
    expect((await beginPhoto(repC, "p.pdf", "application/pdf", 100)).error?.hint).toBe("file_type");

    const png = await sharp({ create: { width: 30, height: 20, channels: 4, background: "#1e4d3a" } }).png().toBuffer();
    const begun = await beginPhoto(repC, "site.png", "image/png", png.length);
    expect(begun.error).toBeNull();
    photo = begun.data as { id: string; path: string };
    expect(await upload(photo.path, png, "image/png")).toBe(200);
    const out = await files.finalizeUpload(await row(photo.id));
    expect(out.ok).toBe(true);
    const r = await row(photo.id);
    expect(r.mime).toBe("image/jpeg"); // re-saved as JPEG
    expect((await rep2C.from("files").select("id").eq("id", photo.id)).data).toEqual([]);
    expect((await techC.from("files").select("id").eq("id", photo.id)).data).toEqual([]);
  });

  it("allows at most four unsent photos", async () => {
    for (let i = 0; i < 3; i++) expect((await beginPhoto(repC, `p${i}.jpg`, "image/jpeg", 100)).error).toBeNull();
    expect((await beginPhoto(repC, "p5.jpg", "image/jpeg", 100)).error?.hint).toBe("too_many_files");
    // Unfinished uploads block submitting; remove them.
    const { data: pending } = await repC.from("files").select("id").eq("requirement_id", reqId).eq("status", "pending");
    expect((await repC.rpc("submit_evidence", { p_requirement_id: reqId, p_body: "Did it.", p_request_key: randomUUID() })).error?.hint).toBe("upload_pending");
    for (const p of pending!) expect((await repC.rpc("delete_file", { p_file_id: p.id })).error).toBeNull();
  });

  it("submitting attaches the photos; they can no longer be removed", async () => {
    const sub = await repC.rpc("submit_evidence", { p_requirement_id: reqId, p_body: "Rode along with a senior rep.", p_request_key: randomUUID() });
    expect(sub.error).toBeNull();
    const evidenceId = (sub.data as { evidence_id: string }).evidence_id;
    expect((await row(photo.id)).evidence_id).toBe(evidenceId);
    expect((await repC.rpc("delete_file", { p_file_id: photo.id })).error?.hint).toBe("not_found");
    expect((await beginPhoto(repC, "late.jpg", "image/jpeg", 100)).error?.hint).toBe("review_pending");
    const { data: seen } = await admin.from("evidence").select("id, files(id)").eq("id", evidenceId).single();
    expect((seen as unknown as { files: { id: string }[] }).files.map((f) => f.id)).toEqual([photo.id]);

    expect((await admin.rpc("review_evidence", { p_evidence_id: evidenceId, p_checks: { r1: true }, p_decision: "approved", p_comments: "" })).error).toBeNull();
  });

  it("issues a numbered certificate readable only by the learner and admins", async () => {
    const { data: c } = await repC.from("clearances").select("id, certificate_no").eq("membership_id", rep.membershipId).single();
    clearanceId = c!.id;
    expect(c!.certificate_no).toBe(1);

    const { data: mine } = await repC.rpc("certificate", { p_clearance_id: clearanceId });
    const cert = mine as Record<string, unknown>;
    expect(cert.number).toBe(1);
    expect(cert.role).toBe("sales");
    expect(cert.courses).toHaveLength(1);
    expect(cert.signed_off_by).toBeTruthy();
    expect(cert.revoke_reason).toBeNull();
    expect((await techC.rpc("certificate", { p_clearance_id: clearanceId })).data).toBeNull();
    expect((await rep2C.rpc("certificate", { p_clearance_id: clearanceId })).data).toBeNull();
    expect((await anon().rpc("certificate", { p_clearance_id: clearanceId })).error).not.toBeNull();
    expect(((await admin.rpc("certificate", { p_clearance_id: clearanceId })).data as Record<string, unknown>).learner).toBeTruthy();
  });

  it("numbers certificates in order and shows revocation", async () => {
    const other = await createMember(org, "sales");
    const otherC = await signIn(other.email);
    await admin.rpc("assign_path", { p_path_id: pathId, p_membership_ids: [other.membershipId], p_role: null, p_cohort_id: null, p_due_at: null });
    const { data: r } = await otherC.from("requirements").select("id, enrollments!inner(course_id)").eq("enrollments.course_id", signoffCourse).single();
    const sub = await otherC.rpc("submit_evidence", { p_requirement_id: r!.id, p_body: "Done.", p_request_key: randomUUID() });
    await admin.rpc("review_evidence", { p_evidence_id: (sub.data as { evidence_id: string }).evidence_id, p_checks: { r1: true }, p_decision: "approved", p_comments: "" });
    const { data: c2 } = await otherC.from("clearances").select("certificate_no").single();
    expect(c2!.certificate_no).toBe(2);

    expect((await admin.rpc("revoke_clearance", { p_clearance_id: clearanceId, p_reason: "Fixture revoke" })).error).toBeNull();
    const learnerView = (await repC.rpc("certificate", { p_clearance_id: clearanceId })).data as Record<string, unknown>;
    expect(learnerView.revoked_at).toBeTruthy();
    expect(learnerView.revoke_reason).toBeNull();
    expect(((await admin.rpc("certificate", { p_clearance_id: clearanceId })).data as Record<string, unknown>).revoke_reason).toBe("Fixture revoke");
    expect(adminUser.id).toBeTruthy();
  });
});

describe("housekeeping", () => {
  it("is server-only and clears unfinished uploads", async () => {
    expect((await repC.rpc("storage_housekeeping")).error).not.toBeNull();
    expect((await admin.rpc("storage_housekeeping")).error).not.toBeNull();
    const draftCourse = (await admin.rpc("create_course", { p_title: uniq("Stale") })).data as string;
    const v = (await admin.from("course_versions").select("id").eq("course_id", draftCourse).single()).data!.id;
    const l = (await admin.rpc("add_lesson", { p_version_id: v, p_title: "Stale lesson" })).data as string;
    const begun = (await beginLesson(admin, l, "never.pdf", "application/pdf", 100)).data as { id: string };
    await service().from("files").update({ created_at: new Date(Date.now() - 2 * 86400_000).toISOString() }).eq("id", begun.id);
    expect((await service().rpc("storage_housekeeping")).error).toBeNull();
    expect((await service().from("files").select("id").eq("id", begun.id)).data).toEqual([]);
  });
});
