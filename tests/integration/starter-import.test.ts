import { describe, expect, it } from "vitest";
import { createOrg, service, signIn, createMember } from "./helpers";

// Fictional fixture modules; never the real answer file.
const mod = (id: string, audience: string, order: number, extra: Record<string, unknown> = {}) => ({
  id, audience, order, title: `Fixture ${id}`, objective: "Goal", reading: "Read this.", practice: "Try it.",
  question: "Pick B?", options: ["A", "B"], correct_index: 1, explanation: "Because B.", required: true, review: [], minutes: 10,
  requires_company_procedure: false, ...extra,
});
const MODULES = [
  mod("X01", "Everyone", 1),
  mod("XS1", "Sales", 1),
  mod("XS2", "Sales", 2, { review: ["Asks permission", "Respects refusal"] }),
  mod("XT1", "Technician", 1, { requires_company_procedure: true }),
];

describe("starter template import", () => {
  it("is not callable by signed-in users", async () => {
    const org = await createOrg();
    const admin = await createMember(org, "admin");
    const client = await signIn(admin.email);
    const { error } = await client.rpc("import_starter_template", { p_org: org, p_modules: MODULES });
    expect(error).not.toBeNull();
  });

  it("rejects the whole file on a bad row and writes nothing", async () => {
    const org = await createOrg();
    const bad = [...MODULES, mod("X99", "Managers", 1)];
    const { error } = await service().rpc("import_starter_template", { p_org: org, p_modules: bad });
    expect(error?.message).toMatch(/unknown audience/);
    const missingKey = [mod("X01", "Everyone", 1, { correct_index: 5 })];
    expect((await service().rpc("import_starter_template", { p_org: org, p_modules: missingKey })).error?.message).toMatch(/answer key/);
    const dup = [mod("X01", "Everyone", 1), mod("X01", "Sales", 1)];
    expect((await service().rpc("import_starter_template", { p_org: org, p_modules: dup })).error?.message).toMatch(/duplicate/);
    const { count } = await service().from("courses").select("id", { count: "exact", head: true }).eq("org_id", org);
    expect(count).toBe(0);
  });

  it("creates drafts and paths once; re-running creates nothing", async () => {
    const org = await createOrg();
    const first = await service().rpc("import_starter_template", { p_org: org, p_modules: MODULES });
    expect(first.data).toEqual({ courses_created: 4, courses_skipped: 0, paths_created: 2 });
    const again = await service().rpc("import_starter_template", { p_org: org, p_modules: MODULES });
    expect(again.data).toEqual({ courses_created: 0, courses_skipped: 4, paths_created: 0 });

    const db = service();
    const { data: versions } = await db.from("course_versions").select("status").eq("org_id", org);
    expect(versions!.every((v) => v.status === "draft")).toBe(true);

    const { data: s2 } = await db.from("courses").select("id, course_versions(lessons(id, require_approval, rubric, questions(options, question_keys(correct_option_id))))").eq("org_id", org).eq("seed_code", "XS2").single();
    type S2 = { course_versions: { lessons: { require_approval: boolean; rubric: unknown; questions: { options: unknown; question_keys: { correct_option_id: string } }[] }[] }[] };
    const lesson = (s2 as unknown as S2).course_versions[0]!.lessons[0]!;
    expect(lesson.require_approval).toBe(true);
    expect(lesson.rubric).toEqual([{ id: "r1", text: "Asks permission" }, { id: "r2", text: "Respects refusal" }]);
    expect(lesson.questions[0]!.options).toEqual([{ id: "a", text: "A" }, { id: "b", text: "B" }]);
    expect(lesson.questions[0]!.question_keys.correct_option_id).toBe("b");

    const { data: sales } = await db.from("paths").select("path_versions(path_items(position, courses(seed_code)))").eq("org_id", org).eq("seed_code", "SALES").single();
    type Items = { path_versions: { path_items: { position: number; courses: { seed_code: string } }[] }[] };
    const order = (sales as unknown as Items).path_versions[0]!.path_items.sort((a, b) => a.position - b.position).map((i) => i.courses.seed_code);
    expect(order).toEqual(["X01", "XS1", "XS2"]);
  });
});
