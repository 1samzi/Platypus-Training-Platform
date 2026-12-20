import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminSession, createMember, createOrg, service, signIn, uniq } from "./helpers";

// Word course import: one RPC creates the whole draft course, with the same rules as the builder.
const fields = (title: string, extra: Record<string, unknown> = {}) => ({
  title, objective: "", minutes: 5, body: "Fixture reading.", video_url: null, require_ack: true,
  practice_prompt: "", require_practice: false, required: true, require_approval: false, rubric: [], ...extra,
});
const q = {
  prompt: "Pick B", points: 1, explanation: "Because.",
  options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct_option_id: "b",
};

let org: string;
let admin: SupabaseClient;

beforeAll(async () => {
  org = await createOrg();
  ({ client: admin } = await adminSession(org));
});

describe("import_course", () => {
  it("creates a draft course with lessons, questions and private answer keys", async () => {
    const title = uniq("Imported");
    const { data: id, error } = await admin.rpc("import_course", {
      p_course: {
        title, description: "From Word", pass_mark: 70, xp: 450,
        lessons: [
          { fields: fields("One"), questions: [q] },
          { fields: fields("Two", { require_approval: true, rubric: [{ id: "r1", text: "Checked" }] }), questions: [] },
        ],
      },
    });
    expect(error).toBeNull();
    const db = service();
    const { data: v } = await db.from("course_versions").select("id, status, pass_mark, description").eq("course_id", id).single();
    expect(v).toMatchObject({ status: "draft", pass_mark: 70, description: "From Word" });
    expect((await db.from("courses").select("xp").eq("id", id).single()).data!.xp).toBe(450);
    const { data: lessons } = await db.from("lessons").select("id, title, position, require_approval, rubric").eq("course_version_id", v!.id).order("position");
    expect(lessons!.map((l) => l.title)).toEqual(["One", "Two"]);
    expect(lessons![1]!.rubric).toEqual([{ id: "r1", text: "Checked" }]);
    const { data: keys } = await db.from("question_keys").select("correct_option_id, questions!inner(lesson_id)").eq("questions.lesson_id", lessons![0]!.id);
    expect(keys).toEqual([expect.objectContaining({ correct_option_id: "b" })]);
    const { data: audit } = await db.from("audit_events").select("action").eq("target_id", id).eq("action", "course.import");
    expect(audit).toHaveLength(1);
  });

  it("saves nothing when any lesson is invalid", async () => {
    const title = uniq("Broken");
    const { error } = await admin.rpc("import_course", {
      p_course: { title, pass_mark: 80, lessons: [{ fields: fields("Fine"), questions: [] }, { fields: fields("Bad", { require_practice: true }), questions: [] }] },
    });
    expect(error).not.toBeNull();
    const { data } = await service().from("courses").select("id").eq("title", title);
    expect(data).toEqual([]);
  });

  it("refuses an empty course", async () => {
    const { error } = await admin.rpc("import_course", { p_course: { title: uniq("Empty"), lessons: [] } });
    expect(error?.hint).toBe("import_lessons");
  });

  it("refuses learners and admins without two-step verification", async () => {
    const rep = await signIn((await createMember(org, "sales")).email);
    const adminNoMfa = await signIn((await createMember(org, "admin")).email);
    for (const c of [rep, adminNoMfa]) {
      const title = uniq("Sneaky");
      const { error } = await c.rpc("import_course", { p_course: { title, lessons: [{ fields: fields("x"), questions: [] }] } });
      expect(error).not.toBeNull();
      const { data } = await service().from("courses").select("id").eq("title", title);
      expect(data).toEqual([]);
    }
  });
});
