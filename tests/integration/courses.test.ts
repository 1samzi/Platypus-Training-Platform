import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminSession, createMember, createOrg, service, signIn, uniq, type TestUser } from "./helpers";

// Fictional fixture content only. Never copy real assessment answers into tests.
function fiveQuestionQuiz() {
  return Array.from({ length: 5 }, (_, i) => ({
    prompt: `Fixture question ${i + 1}`,
    points: 1,
    options: [
      { id: `q${i}-a`, text: "Option A" },
      { id: `q${i}-b`, text: "Option B" },
    ],
    correct_option_id: `q${i}-b`,
    explanation: `Because fixture ${i + 1} says so.`,
  }));
}

const lessonFields = {
  title: "Fixture lesson",
  objective: "Practice the fixture",
  minutes: 6,
  body: "Read this fixture text.",
  video_url: "",
  require_ack: true,
  practice_prompt: "Try it with a partner.",
  require_practice: false,
  required: true,
};

let org: string;
let admin: { user: TestUser; client: SupabaseClient };
let rep: TestUser;
let repClient: SupabaseClient;
let tech: TestUser;
let techClient: SupabaseClient;
let courseId: string;
let v1: string;
let lessonId: string;

async function updatedAt(client: SupabaseClient, id: string) {
  const { data } = await client.from("lessons").select("updated_at").eq("id", id).single();
  return data!.updated_at as string;
}

async function myRequirement(client: SupabaseClient) {
  const { data, error } = await client
    .from("requirements")
    .select("id, completed_at, acknowledged_at, quiz_passed_at, enrollments!inner(course_id)")
    .eq("enrollments.course_id", courseId)
    .single();
  if (error) throw error;
  return data;
}

beforeAll(async () => {
  org = await createOrg();
  admin = await adminSession(org);
  rep = await createMember(org, "sales");
  tech = await createMember(org, "tech");
  repClient = await signIn(rep.email);
  techClient = await signIn(tech.email);

  const created = await admin.client.rpc("create_course", { p_title: uniq("Body language") });
  expect(created.error).toBeNull();
  courseId = created.data as string;
  const { data: version } = await admin.client.from("course_versions").select("id").eq("course_id", courseId).single();
  v1 = version!.id;
});

describe("authoring", () => {
  it("blocks publishing an empty course", async () => {
    const { data } = await admin.client.rpc("version_problems", { p_version_id: v1 });
    expect(data).toContain("Add at least one lesson.");
    const { error } = await admin.client.rpc("publish_version", { p_version_id: v1 });
    expect(error?.hint).toBe("not_publishable");
  });

  it("saves a lesson with a quiz and publishes", async () => {
    const add = await admin.client.rpc("add_lesson", { p_version_id: v1, p_title: "Fixture lesson" });
    expect(add.error).toBeNull();
    lessonId = add.data as string;
    const save = await admin.client.rpc("save_lesson", {
      p_lesson_id: lessonId,
      p_fields: lessonFields,
      p_questions: fiveQuestionQuiz(),
      p_expected_updated_at: await updatedAt(admin.client, lessonId),
    });
    expect(save.error).toBeNull();
    expect((await admin.client.rpc("version_problems", { p_version_id: v1 })).data).toEqual([]);
    expect((await admin.client.rpc("publish_version", { p_version_id: v1 })).error).toBeNull();
  });

  it("rejects a stale save (edited elsewhere)", async () => {
    const draft = await admin.client.rpc("start_draft", { p_course_id: courseId });
    const { data: l } = await admin.client.from("lessons").select("id").eq("course_version_id", draft.data).single();
    const stale = "2000-01-01T00:00:00Z";
    const { error } = await admin.client.rpc("save_lesson", {
      p_lesson_id: l!.id, p_fields: lessonFields, p_questions: [], p_expected_updated_at: stale,
    });
    expect(error?.hint).toBe("stale");
  });

  it("freezes published content", async () => {
    const { error } = await admin.client.from("lessons").update({ title: "Changed" }).eq("id", lessonId);
    expect(error?.hint).toBe("version_frozen");
    const { data } = await service().from("lessons").select("title").eq("id", lessonId).single();
    expect(data?.title).toBe("Fixture lesson");
  });

  it("learners cannot author", async () => {
    expect((await repClient.rpc("create_course", { p_title: "x" })).error?.hint).toBe("forbidden");
    expect((await repClient.rpc("publish_version", { p_version_id: v1 })).error).not.toBeNull();
    expect((await repClient.rpc("assign_course", { p_course_id: courseId, p_membership_ids: [rep.membershipId], p_due_at: null })).error).not.toBeNull();
  });
});

describe("assignment and access", () => {
  it("hides unassigned content", async () => {
    expect((await repClient.from("lessons").select("id").eq("id", lessonId)).data).toEqual([]);
    expect((await repClient.from("questions").select("id").eq("lesson_id", lessonId)).data).toEqual([]);
  });

  it("assigns once and skips duplicates", async () => {
    const first = await admin.client.rpc("assign_course", {
      p_course_id: courseId, p_membership_ids: [rep.membershipId], p_due_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
    });
    expect(first.data).toEqual({ created: 1, skipped: 0 });
    const again = await admin.client.rpc("assign_course", { p_course_id: courseId, p_membership_ids: [rep.membershipId], p_due_at: null });
    expect(again.data).toEqual({ created: 0, skipped: 1 });
  });

  it("the assigned rep can read the lesson and questions, but never the answer keys", async () => {
    expect((await repClient.from("lessons").select("id").eq("id", lessonId)).data).toHaveLength(1);
    const { data: qs } = await repClient.from("questions").select("*").eq("lesson_id", lessonId);
    expect(qs).toHaveLength(5);
    expect(JSON.stringify(qs)).not.toMatch(/correct|explanation/i);
    const keys = await repClient.from("question_keys").select("*");
    expect(keys.error?.code).toBe("42501");
    expect((await repClient.rpc("lesson_answer_keys", { p_lesson_id: lessonId })).error).not.toBeNull();
  });

  it("an unassigned technician cannot read the lesson by direct id", async () => {
    expect((await techClient.from("lessons").select("id").eq("id", lessonId)).data).toEqual([]);
    expect((await techClient.from("requirements").select("id")).data).toEqual([]);
  });
});

describe("grading and completion", () => {
  const answers = (correct: number) =>
    Object.fromEntries(
      [...Array(5).keys()].map((i) => [i, i < correct ? `q${i}-b` : `q${i}-a`]),
    );

  async function answerMap(correct: number) {
    const { data: qs } = await repClient.from("questions").select("id, position").eq("lesson_id", lessonId).order("position");
    const byPos = answers(correct);
    return Object.fromEntries(qs!.map((q) => [q.id, byPos[q.position]]));
  }

  it("3 of 5 fails and gives no explanations", async () => {
    const req = await myRequirement(repClient);
    const { data, error } = await repClient.rpc("submit_attempt", {
      p_requirement_id: req.id, p_answers: await answerMap(3), p_request_key: randomUUID(),
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({ score_points: 3, max_points: 5, passed: false, completed: false });
    expect(data.results.filter((r: { correct: boolean }) => !r.correct)).toHaveLength(2);
    expect(data.results.every((r: { explanation: string | null }) => r.explanation === null)).toBe(true);
  });

  it("a duplicate submission (same request key) is stored once", async () => {
    const req = await myRequirement(repClient);
    const key = randomUUID();
    const a = await repClient.rpc("submit_attempt", { p_requirement_id: req.id, p_answers: await answerMap(1), p_request_key: key });
    const b = await repClient.rpc("submit_attempt", { p_requirement_id: req.id, p_answers: await answerMap(5), p_request_key: key });
    expect(b.data.attempt_id).toBe(a.data.attempt_id);
    expect(b.data.passed).toBe(false);
    const { count } = await repClient.from("attempts").select("id", { count: "exact", head: true }).eq("requirement_id", req.id);
    expect(count).toBe(2);
  });

  it("4 of 5 passes, shows explanations, but the lesson waits for the reading acknowledgement", async () => {
    const req = await myRequirement(repClient);
    const { data } = await repClient.rpc("submit_attempt", {
      p_requirement_id: req.id, p_answers: await answerMap(4), p_request_key: randomUUID(),
    });
    expect(data).toMatchObject({ score_points: 4, passed: true, completed: false });
    expect(data.results[0].explanation).toMatch(/fixture/);
    const ack = await repClient.rpc("update_progress", {
      p_requirement_id: req.id, p_acknowledge: true, p_practice_done: false, p_position_seconds: null,
    });
    expect(ack.data.completed_at).not.toBeNull();
    const { data: enr } = await repClient.from("enrollments").select("completed_at").eq("course_id", courseId).single();
    expect(enr?.completed_at).not.toBeNull();
  });

  it("a later failed attempt cannot undo the pass", async () => {
    const req = await myRequirement(repClient);
    await repClient.rpc("submit_attempt", { p_requirement_id: req.id, p_answers: await answerMap(0), p_request_key: randomUUID() });
    const after = await myRequirement(repClient);
    expect(after.quiz_passed_at).not.toBeNull();
    expect(after.completed_at).not.toBeNull();
  });

  it("learners cannot forge scores or completion", async () => {
    const req = await myRequirement(repClient);
    const insert = await repClient.from("attempts").insert({
      org_id: org, requirement_id: req.id, membership_id: rep.membershipId, request_key: randomUUID(),
      answers: {}, score_points: 5, max_points: 5, passed: true,
    });
    expect(insert.error).not.toBeNull();
    const upd = await repClient.from("requirements").update({ completed_at: new Date().toISOString() }).eq("id", req.id);
    expect(upd.error).not.toBeNull();
    const other = await techClient.rpc("update_progress", { p_requirement_id: req.id, p_acknowledge: true, p_practice_done: false, p_position_seconds: null });
    expect(other.error?.hint).toBe("not_found");
  });

  it("past attempts are immutable", async () => {
    const { error } = await service().from("attempts").delete().eq("membership_id", rep.membershipId);
    expect(error).not.toBeNull();
  });
});

describe("versioning", () => {
  it("a new version does not change existing assignments; new assignments get it", async () => {
    const draft = (await admin.client.rpc("start_draft", { p_course_id: courseId })).data as string;
    const { data: l } = await admin.client.from("lessons").select("id").eq("course_version_id", draft).single();
    const save = await admin.client.rpc("save_lesson", {
      p_lesson_id: l!.id, p_fields: { ...lessonFields, title: "Fixture lesson v2" }, p_questions: fiveQuestionQuiz(),
      p_expected_updated_at: await updatedAt(admin.client, l!.id),
    });
    expect(save.error).toBeNull();
    expect((await admin.client.rpc("publish_version", { p_version_id: draft })).error).toBeNull();

    const { data: mine } = await repClient.from("lessons").select("title");
    expect(mine?.map((x) => x.title)).toEqual(["Fixture lesson"]);
    const req = await myRequirement(repClient);
    expect(req.completed_at).not.toBeNull();

    const late = await createMember(org, "sales");
    await admin.client.rpc("assign_course", { p_course_id: courseId, p_membership_ids: [late.membershipId], p_due_at: null });
    const lateClient = await signIn(late.email);
    const { data: theirs } = await lateClient.from("lessons").select("title");
    expect(theirs?.map((x) => x.title)).toEqual(["Fixture lesson v2"]);
  });
});

describe("notes", () => {
  it("are private to their author", async () => {
    const { data: l } = await repClient.from("lessons").select("lineage_id").limit(1).single();
    const ins = await repClient.from("notes").insert({ org_id: org, membership_id: rep.membershipId, lesson_lineage_id: l!.lineage_id, body: "my private note" });
    expect(ins.error).toBeNull();
    expect((await admin.client.from("notes").select("id")).data).toEqual([]);
    expect((await techClient.from("notes").select("id")).data).toEqual([]);
    const spoof = await techClient.from("notes").insert({ org_id: org, membership_id: rep.membershipId, lesson_lineage_id: l!.lineage_id, body: "x" });
    expect(spoof.error).not.toBeNull();
  });
});
