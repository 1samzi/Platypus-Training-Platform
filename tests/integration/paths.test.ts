import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminSession, createMember, createOrg, service, signIn, uniq, type TestUser } from "./helpers";

// Fictional fixtures only.
const base = {
  objective: "", minutes: 5, body: "Fixture reading.", video_url: "", require_ack: true,
  practice_prompt: "", require_practice: false, required: true, require_approval: false, rubric: [] as { id: string; text: string }[],
};

let org: string;
let admin: SupabaseClient;
let rep: TestUser, repC: SupabaseClient;
let tech: TestUser, techC: SupabaseClient;
let cohortRep: TestUser;
let cohortId: string;
const course: Record<string, string> = {};
let salesPath: string, techPath: string;
let salesV: string;
const item: Record<string, string> = {};

async function makeCourse(key: string, fields: Partial<typeof base> = {}, publish = true) {
  const id = (await admin.rpc("create_course", { p_title: uniq(key) })).data as string;
  const { data: v } = await admin.from("course_versions").select("id").eq("course_id", id).single();
  const lesson = (await admin.rpc("add_lesson", { p_version_id: v!.id, p_title: `${key} lesson` })).data as string;
  const { data: l } = await admin.from("lessons").select("updated_at").eq("id", lesson).single();
  const saved = await admin.rpc("save_lesson", {
    p_lesson_id: lesson, p_fields: { ...base, title: `${key} lesson`, ...fields }, p_questions: [], p_expected_updated_at: l!.updated_at,
  });
  expect(saved.error).toBeNull();
  if (publish) expect((await admin.rpc("publish_version", { p_version_id: v!.id })).error).toBeNull();
  course[key] = id;
  return id;
}

async function reqFor(client: SupabaseClient, courseId: string) {
  const { data, error } = await client
    .from("requirements")
    .select("id, completed_at, enrollments!inner(id, course_id, completed_at)")
    .eq("enrollments.course_id", courseId)
    .single();
  if (error) throw error;
  return data as unknown as { id: string; completed_at: string | null; enrollments: { id: string; completed_at: string | null } };
}

async function ack(client: SupabaseClient, courseId: string) {
  const r = await reqFor(client, courseId);
  return client.rpc("update_progress", { p_requirement_id: r.id, p_acknowledge: true, p_practice_done: false, p_position_seconds: null });
}

beforeAll(async () => {
  org = await createOrg();
  admin = (await adminSession(org)).client;
  rep = await createMember(org, "sales");
  tech = await createMember(org, "tech");
  cohortRep = await createMember(org, "tech");
  repC = await signIn(rep.email);
  techC = await signIn(tech.email);
  const { data: cohort } = await admin.from("cohorts").insert({ org_id: org, label: uniq("cohort") }).select("id").single();
  cohortId = cohort!.id;
  await service().from("cohort_members").insert({ org_id: org, cohort_id: cohortId, membership_id: cohortRep.membershipId });

  await makeCourse("shared");
  await makeCourse("sales2");
  await makeCourse("optional");
  await makeCourse("techOnly");
  await makeCourse("practical", { require_approval: true, rubric: [{ id: "r1", text: "Asks permission" }, { id: "r2", text: "Respects refusal" }] });
});

describe("building paths", () => {
  it("validates before publishing", async () => {
    salesPath = (await admin.rpc("create_path", { p_title: uniq("Sales path") })).data as string;
    const { data: v } = await admin.from("path_versions").select("id").eq("path_id", salesPath).single();
    salesV = v!.id;
    expect((await admin.rpc("path_problems", { p_version_id: salesV })).data).toContain("Add at least one required course.");

    const draftOnly = await makeCourse("unpublished", {}, false);
    const added = await admin.rpc("add_path_item", { p_version_id: salesV, p_course_id: draftOnly });
    expect((await admin.rpc("path_problems", { p_version_id: salesV })).data.join(" ")).toMatch(/Publish “/);
    await admin.rpc("remove_path_item", { p_item_id: added.data });

    for (const key of ["shared", "sales2", "optional", "practical"]) {
      const r = await admin.rpc("add_path_item", { p_version_id: salesV, p_course_id: course[key] });
      expect(r.error).toBeNull();
      item[key] = r.data as string;
    }
    expect((await admin.rpc("add_path_item", { p_version_id: salesV, p_course_id: course.shared })).error?.hint).toBe("duplicate_item");
  });

  it("defaults to sequential prerequisites and rejects loops", async () => {
    const { data } = await admin.from("path_item_prereqs").select("item_id, requires_item_id").eq("item_id", item.sales2);
    expect(data).toEqual([{ item_id: item.sales2, requires_item_id: item.shared }]);
    const loop = await admin.rpc("set_path_item", { p_item_id: item.shared, p_required: true, p_requires: [item.practical] });
    expect(loop.error?.hint).toBe("prereq_cycle");
    // Optional course with no prerequisite; the practical needs sales2 only (parallel to optional).
    expect((await admin.rpc("set_path_item", { p_item_id: item.optional, p_required: false, p_requires: [] })).error).toBeNull();
    expect((await admin.rpc("set_path_item", { p_item_id: item.practical, p_required: true, p_requires: [item.sales2] })).error).toBeNull();
  });

  it("publishes, then freezes", async () => {
    expect((await admin.rpc("path_problems", { p_version_id: salesV })).data).toEqual([]);
    expect((await admin.rpc("publish_path", { p_version_id: salesV })).error).toBeNull();
    const { data: pinned } = await admin.from("path_items").select("course_version_id").eq("path_version_id", salesV);
    expect(pinned!.every((p) => p.course_version_id)).toBe(true);
    expect((await admin.rpc("add_path_item", { p_version_id: salesV, p_course_id: course.techOnly })).error?.hint).toBe("version_frozen");
  });

  it("learners cannot build or assign paths", async () => {
    expect((await repC.rpc("create_path", { p_title: "x" })).error?.hint).toBe("forbidden");
    expect((await repC.rpc("assign_path", { p_path_id: salesPath, p_membership_ids: [rep.membershipId], p_role: null, p_cohort_id: null, p_due_at: null })).error).not.toBeNull();
  });
});

describe("assigning", () => {
  it("assigns by role and skips duplicates", async () => {
    const r = await admin.rpc("assign_path", { p_path_id: salesPath, p_membership_ids: [], p_role: "sales", p_cohort_id: null, p_due_at: null });
    expect(r.error).toBeNull();
    expect(r.data.created).toBeGreaterThanOrEqual(1);
    const again = await admin.rpc("assign_path", { p_path_id: salesPath, p_membership_ids: [rep.membershipId], p_role: null, p_cohort_id: null, p_due_at: null });
    expect(again.data).toEqual({ created: 0, skipped: 1 });
    expect((await techC.from("path_enrollments").select("id")).data).toEqual([]);
  });

  it("assigns by cohort and reuses shared courses across paths", async () => {
    techPath = (await admin.rpc("create_path", { p_title: uniq("Tech path") })).data as string;
    const { data: v } = await admin.from("path_versions").select("id").eq("path_id", techPath).single();
    await admin.rpc("add_path_item", { p_version_id: v!.id, p_course_id: course.shared });
    await admin.rpc("add_path_item", { p_version_id: v!.id, p_course_id: course.techOnly });
    expect((await admin.rpc("publish_path", { p_version_id: v!.id })).error).toBeNull();

    const byCohort = await admin.rpc("assign_path", { p_path_id: techPath, p_membership_ids: [], p_role: null, p_cohort_id: cohortId, p_due_at: null });
    expect(byCohort.data).toEqual({ created: 1, skipped: 0 });
    // The rep also gets the tech path: the shared course is not duplicated.
    await admin.rpc("assign_path", { p_path_id: techPath, p_membership_ids: [rep.membershipId], p_role: null, p_cohort_id: null, p_due_at: null });
    const { count } = await repC.from("enrollments").select("id", { count: "exact", head: true }).eq("course_id", course.shared);
    expect(count).toBe(1);
  });

  it("a technician cannot see the sales path or its courses", async () => {
    expect((await techC.from("paths").select("id").eq("id", salesPath)).data).toEqual([]);
    expect((await techC.from("path_items").select("id").eq("path_version_id", salesV)).data).toEqual([]);
    expect((await techC.from("enrollments").select("id").eq("course_id", course.sales2)).data).toEqual([]);
  });
});

describe("prerequisites", () => {
  it("locks later courses and explains why", async () => {
    const { error } = await ack(repC, course.sales2);
    expect(error?.hint).toBe("locked");
    const { data: locks } = await repC.rpc("learner_locks");
    const sales2 = await reqFor(repC, course.sales2);
    const lock = locks.find((l: { enrollment_id: string }) => l.enrollment_id === sales2.enrollments.id);
    expect(lock.blocked_by).toHaveLength(1);
    expect(lock.blocked_by[0]).toMatch(/shared/);
  });

  it("unlocks once the prerequisite is complete; optional courses are never locked", async () => {
    expect((await ack(repC, course.shared)).error).toBeNull();
    expect((await ack(repC, course.sales2)).error).toBeNull();
    const opt = await reqFor(repC, course.optional);
    const { data: locks } = await repC.rpc("learner_locks");
    expect(locks.find((l: { enrollment_id: string }) => l.enrollment_id === opt.enrollments.id)).toBeUndefined();
  });
});

describe("practical review and clearance", () => {
  let evidence1: string;

  it("one requirement short: not cleared", async () => {
    const { data } = await repC.from("clearances").select("id");
    expect(data).toEqual([]);
    const { data: pe } = await repC.from("path_enrollments").select("completed_at").eq("path_id", salesPath).single();
    expect(pe?.completed_at).toBeNull();
  });

  it("evidence needs the other steps first, and one pending submission at a time", async () => {
    const r = await reqFor(repC, course.practical);
    const early = await repC.rpc("submit_evidence", { p_requirement_id: r.id, p_body: "Did it", p_request_key: randomUUID() });
    expect(early.error?.hint).toBe("evidence_early");
    await ack(repC, course.practical);
    const key = randomUUID();
    const first = await repC.rpc("submit_evidence", { p_requirement_id: r.id, p_body: "Role-played with Sam", p_request_key: key });
    expect(first.data).toMatchObject({ revision: 1, status: "pending" });
    evidence1 = first.data.evidence_id;
    const dup = await repC.rpc("submit_evidence", { p_requirement_id: r.id, p_body: "Role-played with Sam", p_request_key: key });
    expect(dup.data.evidence_id).toBe(evidence1);
    const second = await repC.rpc("submit_evidence", { p_requirement_id: r.id, p_body: "again", p_request_key: randomUUID() });
    expect(second.error?.hint).toBe("review_pending");
  });

  it("learners cannot review; approval needs every checklist item; revision needs a comment", async () => {
    expect((await repC.rpc("review_evidence", { p_evidence_id: evidence1, p_checks: { r1: true, r2: true }, p_decision: "approved", p_comments: "" })).error).not.toBeNull();
    expect((await techC.from("evidence").select("id")).data).toEqual([]);
    const partial = await admin.rpc("review_evidence", { p_evidence_id: evidence1, p_checks: { r1: true }, p_decision: "approved", p_comments: "" });
    expect(partial.error?.hint).toBe("rubric_incomplete");
    const silent = await admin.rpc("review_evidence", { p_evidence_id: evidence1, p_checks: { r1: true }, p_decision: "changes_requested", p_comments: " " });
    expect(silent.error?.hint).toBe("comment_required");
    const revise = await admin.rpc("review_evidence", { p_evidence_id: evidence1, p_checks: { r1: true, r2: false }, p_decision: "changes_requested", p_comments: "Pause after a no." });
    expect(revise.error).toBeNull();
    const again = await admin.rpc("review_evidence", { p_evidence_id: evidence1, p_checks: { r1: true, r2: true }, p_decision: "approved", p_comments: "" });
    expect(again.error?.hint).toBe("stale");
  });

  it("the learner sees the feedback, resubmits, and approval clears them exactly once", async () => {
    const { data: fb } = await repC.from("reviews").select("decision, comments");
    expect(fb).toEqual([{ decision: "changes_requested", comments: "Pause after a no." }]);
    const r = await reqFor(repC, course.practical);
    const second = await repC.rpc("submit_evidence", { p_requirement_id: r.id, p_body: "Paused and left politely", p_request_key: randomUUID() });
    expect(second.data).toMatchObject({ revision: 2, status: "pending" });
    const ok = await admin.rpc("review_evidence", { p_evidence_id: second.data.evidence_id, p_checks: { r1: true, r2: true }, p_decision: "approved", p_comments: "" });
    expect(ok.error).toBeNull();

    // Optional course left undone; still complete and cleared.
    const { data: pe } = await repC.from("path_enrollments").select("id, completed_at").eq("path_id", salesPath).single();
    expect(pe?.completed_at).not.toBeNull();
    const { data: clr } = await repC.from("clearances").select("id, path_enrollment_id").eq("path_enrollment_id", pe!.id);
    expect(clr).toHaveLength(1);
    expect((await reqFor(repC, course.practical)).completed_at).not.toBeNull();
  });

  it("revoking a clearance needs a reason and keeps history", async () => {
    const { data: clr } = await admin.from("clearances").select("id").eq("membership_id", rep.membershipId).single();
    expect((await admin.rpc("revoke_clearance", { p_clearance_id: clr!.id, p_reason: "" })).error?.hint).toBe("reason_required");
    expect((await repC.rpc("revoke_clearance", { p_clearance_id: clr!.id, p_reason: "x" })).error).not.toBeNull();
    expect((await admin.rpc("revoke_clearance", { p_clearance_id: clr!.id, p_reason: "Re-check after complaint" })).error).toBeNull();
    const { data } = await admin.from("clearances").select("revoked_at, revoke_reason").eq("id", clr!.id).single();
    expect(data).toMatchObject({ revoke_reason: "Re-check after complaint" });
  });

  it("reviews are immutable", async () => {
    const { error } = await service().from("reviews").delete().eq("org_id", org);
    expect(error).not.toBeNull();
  });
});

describe("path versions", () => {
  it("a new draft copies items and prerequisites", async () => {
    const draft = (await admin.rpc("start_path_draft", { p_path_id: salesPath })).data as string;
    const { data: items } = await admin.from("path_items").select("id, course_id, required").eq("path_version_id", draft);
    expect(items).toHaveLength(4);
    const { count } = await admin
      .from("path_item_prereqs")
      .select("item_id", { count: "exact", head: true })
      .in("item_id", items!.map((i) => i.id));
    expect(count).toBe(2);
  });
});
