import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminSession, createMember, createOrg, service, signIn, uniq, type TestUser } from "./helpers";

// Milestone 6: XP, streaks, badges and cohort leaderboards. Fictional fixtures only.
const base = {
  objective: "", body: "Fixture reading.", video_url: "", require_ack: true,
  practice_prompt: "", require_practice: false, required: true, require_approval: false, rubric: [] as { id: string; text: string }[],
};

type Game = {
  xp: number; streak: number; best_streak: number; courses_cleared: number; courses_total: number;
  course_xp: Record<string, number>; badges: { code: string; earned_at: string | null }[];
};
const earned = (g: Game) => g.badges.filter((b) => b.earned_at).map((b) => b.code);

/** Calendar date in Alberta (permanent UTC−6 from November 2026). */
const albertaDay = (offsetDays = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Etc/GMT+6" }).format(new Date(Date.now() + offsetDays * 86_400_000));

let org: string;
let admin: SupabaseClient;
let repA: TestUser, repAC: SupabaseClient;
let repB: TestUser, repBC: SupabaseClient;
let tech: TestUser, techC: SupabaseClient;
let cohortA: string, cohortB: string;
let course10: string, course300: string;

async function makeCourse(title: string, minutes: number) {
  const id = (await admin.rpc("create_course", { p_title: uniq(title) })).data as string;
  const { data: v } = await admin.from("course_versions").select("id").eq("course_id", id).single();
  const lesson = (await admin.rpc("add_lesson", { p_version_id: v!.id, p_title: title })).data as string;
  const { data: l } = await admin.from("lessons").select("updated_at").eq("id", lesson).single();
  const saved = await admin.rpc("save_lesson", {
    p_lesson_id: lesson, p_fields: { ...base, title, minutes }, p_questions: [], p_expected_updated_at: l!.updated_at,
  });
  expect(saved.error).toBeNull();
  expect((await admin.rpc("publish_version", { p_version_id: v!.id })).error).toBeNull();
  return id;
}

async function finish(client: SupabaseClient, courseId: string) {
  const { data } = await client.from("requirements").select("id, enrollments!inner(course_id)").eq("enrollments.course_id", courseId).single();
  const r = await client.rpc("update_progress", { p_requirement_id: data!.id, p_acknowledge: true, p_practice_done: false, p_position_seconds: null });
  expect(r.error).toBeNull();
}

beforeAll(async () => {
  org = await createOrg();
  admin = (await adminSession(org)).client;
  repA = await createMember(org, "sales");
  repB = await createMember(org, "sales");
  tech = await createMember(org, "tech");
  [repAC, repBC, techC] = await Promise.all([signIn(repA.email), signIn(repB.email), signIn(tech.email)]);

  const db = service();
  cohortA = (await db.from("cohorts").insert({ org_id: org, label: uniq("Sales cohort") }).select("id").single()).data!.id;
  cohortB = (await db.from("cohorts").insert({ org_id: org, label: uniq("Tech cohort") }).select("id").single()).data!.id;
  await db.from("cohort_members").insert([
    { org_id: org, cohort_id: cohortA, membership_id: repA.membershipId },
    { org_id: org, cohort_id: cohortA, membership_id: repB.membershipId },
    { org_id: org, cohort_id: cohortB, membership_id: tech.membershipId },
  ]);

  course10 = await makeCourse("Ten minutes", 10);
  course300 = await makeCourse("Set XP", 5);
  expect((await admin.from("courses").update({ xp: 300 }).eq("id", course300)).error).toBeNull();
  const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
  for (const c of [course10, course300]) {
    expect((await admin.rpc("assign_course", { p_course_id: c, p_membership_ids: [repA.membershipId, repB.membershipId], p_due_at: due })).error).toBeNull();
  }
  await finish(repAC, course10);
  await finish(repAC, course300);
});

describe("XP", () => {
  it("is earned per finished course: automatic from minutes, or the admin's amount", async () => {
    expect((await admin.rpc("course_auto_xp", { p_course: course10 })).data).toBe(100);
    const g = (await repAC.rpc("my_gamification")).data as Game;
    expect(g.xp).toBe(400);
    expect([g.courses_cleared, g.courses_total]).toEqual([2, 2]);
    expect(Object.values(g.course_xp).sort((a, b) => a - b)).toEqual([100, 300]);
    const other = (await repBC.rpc("my_gamification")).data as Game;
    expect(other.xp).toBe(0);
  });

  it("learners cannot change XP or read other people's numbers", async () => {
    await repAC.from("courses").update({ xp: 5000 }).eq("id", course10);
    const { data } = await service().from("courses").select("xp").eq("id", course10).single();
    expect(data!.xp).toBeNull();
    expect((await repAC.rpc("member_gamification", { p_member: repB.membershipId })).data).toBeNull();
    expect((await admin.rpc("my_gamification")).data).toBeNull();
    expect(((await admin.rpc("member_gamification", { p_member: repA.membershipId })).data as Game).xp).toBe(400);
  });
});

describe("streaks and badges", () => {
  it("records a training day for the learner's own activity only", async () => {
    const { data } = await service().from("activity_days").select("day").eq("membership_id", repA.membershipId);
    expect(data!.map((d) => d.day)).toEqual([albertaDay()]);
    expect((await repBC.from("activity_days").select("day").eq("membership_id", repA.membershipId)).data).toEqual([]);
  });

  it("awards badges from real records", async () => {
    const g = (await repAC.rpc("my_gamification")).data as Game;
    expect(g.streak).toBe(1);
    expect(earned(g)).toEqual(expect.arrayContaining(["first_lesson", "first_course", "ahead"]));
    expect(earned(g)).not.toContain("streak_3");
    expect(earned(g)).not.toContain("field_ready");
  });

  it("counts consecutive Calgary days, and a streak survives until the end of the next day", async () => {
    await service().from("activity_days").insert([-3, -2, -1].map((d) => ({ org_id: org, membership_id: repB.membershipId, day: albertaDay(d) })));
    const g = (await repBC.rpc("my_gamification")).data as Game;
    expect([g.streak, g.best_streak]).toEqual([3, 3]);
    expect(earned(g)).toContain("streak_3");
    expect(earned(g)).not.toContain("streak_7");
  });

  it("creates one Badge earned update per badge", async () => {
    await repAC.rpc("sync_badges");
    await repAC.rpc("sync_badges");
    const { data } = await repAC.from("notifications").select("title").eq("kind", "badge");
    expect(data!.map((n) => n.title).sort()).toEqual(["Badge earned: Ahead of Schedule", "Badge earned: Clean Sweep", "Badge earned: First Squeegee"]);
  });
});

describe("cohort leaderboard", () => {
  it("shows a learner their own cohort only, without ids or emails", async () => {
    const board = (await repBC.rpc("cohort_leaderboard")).data as {
      cohort: { id: string }; cohorts: { id: string }[]; rows: Record<string, unknown>[];
    };
    expect(board.cohort.id).toBe(cohortA);
    expect(board.cohorts.map((c) => c.id)).toEqual([cohortA]);
    expect(board.rows.map((r) => [r.rank, r.xp, r.is_me])).toEqual([[1, 400, false], [2, 0, true]]);
    for (const r of board.rows) {
      expect(r.member_id).toBeNull();
      expect(JSON.stringify(r)).not.toContain("@");
    }
    const peek = (await repBC.rpc("cohort_leaderboard", { p_cohort: cohortB })).data as { cohort: unknown; rows: unknown[] };
    expect(peek.cohort).toBeNull();
    expect(peek.rows).toEqual([]);
    expect(((await techC.rpc("cohort_leaderboard")).data as { cohort: { id: string } }).cohort.id).toBe(cohortB);
  });

  it("lets admins see any cohort, with links to people", async () => {
    const board = (await admin.rpc("cohort_leaderboard", { p_cohort: cohortB })).data as { cohorts: unknown[]; rows: { member_id: string }[] };
    expect(board.cohorts.length).toBeGreaterThanOrEqual(2);
    expect(board.rows.map((r) => r.member_id)).toEqual([tech.membershipId]);
  });
});
