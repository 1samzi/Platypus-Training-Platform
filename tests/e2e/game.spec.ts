import { expect, test } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminSession, createMember, createOrg, PASSWORD, service, signIn, uniq } from "../integration/helpers";

// Milestone 6: the trail home, XP, badges and the cohort leaderboard, on desktop and phone.
// Fictional fixtures only.
const base = {
  objective: "", body: "Fixture reading.", video_url: "", require_ack: true,
  practice_prompt: "", require_practice: false, required: true, require_approval: false, rubric: [],
};

async function makeCourse(admin: SupabaseClient, title: string, minutes: number) {
  const id = (await admin.rpc("create_course", { p_title: title })).data as string;
  const { data: v } = await admin.from("course_versions").select("id").eq("course_id", id).single();
  const lesson = (await admin.rpc("add_lesson", { p_version_id: v!.id, p_title: `${title} lesson` })).data as string;
  const { data: l } = await admin.from("lessons").select("updated_at").eq("id", lesson).single();
  await admin.rpc("save_lesson", { p_lesson_id: lesson, p_fields: { ...base, title: `${title} lesson`, minutes }, p_questions: [], p_expected_updated_at: l!.updated_at });
  await admin.rpc("publish_version", { p_version_id: v!.id });
  return id;
}

test("a learner sees XP, the trail, badges and their cohort's leaderboard", async ({ page }) => {
  test.setTimeout(120_000);
  const org = await createOrg();
  const { client: admin } = await adminSession(org);
  const me = await createMember(org, "sales");
  const peer = await createMember(org, "sales");
  const db = service();
  await db.from("memberships").update({ display_name: "Avery Trail" }).eq("id", me.membershipId);
  await db.from("memberships").update({ display_name: "Jordan Peer" }).eq("id", peer.membershipId);
  const cohort = (await db.from("cohorts").insert({ org_id: org, label: "Trail cohort" }).select("id").single()).data!.id;
  await db.from("cohort_members").insert([me, peer].map((m) => ({ org_id: org, cohort_id: cohort, membership_id: m.membershipId })));

  const first = await makeCourse(admin, uniq("Door basics"), 15);
  const second = await makeCourse(admin, uniq("Closing"), 10);
  const path = (await admin.rpc("create_path", { p_title: "Sales trail" })).data as string;
  const { data: pv } = await admin.from("path_versions").select("id").eq("path_id", path).single();
  for (const c of [first, second]) await admin.rpc("add_path_item", { p_version_id: pv!.id, p_course_id: c });
  expect((await admin.rpc("publish_path", { p_version_id: pv!.id })).error).toBeNull();
  expect((await admin.rpc("assign_path", { p_path_id: path, p_membership_ids: [me.membershipId, peer.membershipId], p_role: null, p_cohort_id: null, p_due_at: null })).error).toBeNull();

  // Finish the first course as the learner.
  const meC = await signIn(me.email);
  const { data: req } = await meC.from("requirements").select("id, enrollments!inner(course_id)").eq("enrollments.course_id", first).single();
  expect((await meC.rpc("update_progress", { p_requirement_id: req!.id, p_acknowledge: true, p_practice_done: false, p_position_seconds: null })).error).toBeNull();

  await page.goto("/login/sales");
  await page.getByLabel("Email").fill(me.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/sales/);

  // Header and stats: 15 minutes → 150 XP.
  await expect(page.getByTestId("game-chips")).toContainText("150 XP");
  await expect(page.getByTestId("game-chips")).toContainText("1d");
  await expect(page.getByTestId("stat-xp")).toContainText("150");
  await expect(page.getByTestId("stat-courses")).toContainText("1/2");

  // Trail: first course complete, second is next, path bonus at the end.
  const trail = page.getByTestId("trail");
  await expect(trail.getByRole("heading", { name: "Sales trail" })).toBeVisible();
  await expect(trail.getByTestId("trail-node")).toHaveCount(2);
  await expect(trail.getByTestId("trail-node").nth(0)).toHaveAttribute("data-state", "complete");
  await expect(trail.getByTestId("trail-node").nth(1)).toHaveAttribute("data-state", "current");
  await expect(trail.getByTestId("trail-node").nth(1)).toContainText("+100");
  await expect(trail.getByTestId("trail-bonus")).toContainText("+250");
  await expect(trail.getByText("1/2")).toBeVisible();

  // The current node opens its lesson.
  await trail.getByTestId("trail-node").nth(1).getByRole("link").click();
  await expect(page).toHaveURL(/\/lesson\//);
  await page.goBack();

  // Badges on home and Progress.
  await expect(page.getByRole("list", { name: "Badges you have earned" })).toContainText("First Squeegee");
  await page.goto("/progress");
  await expect(page.getByTestId("badge-first_lesson")).toHaveAttribute("data-earned", "true");
  await expect(page.getByTestId("badge-field_ready")).toHaveAttribute("data-earned", "false");

  // Leaderboard: own cohort, ranked by XP, "You" marked.
  await page.goto("/leaderboard");
  await expect(page.getByRole("heading", { name: "Trail cohort" })).toBeVisible();
  const rows = page.getByTestId("leader-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Avery Trail");
  await expect(rows.nth(0)).toHaveAttribute("data-me", "true");
  await expect(rows.nth(1)).toContainText("Jordan Peer");

  // Badge update in the updates list.
  await page.goto("/notifications");
  await expect(page.getByText("Badge earned: First Squeegee")).toBeVisible();
});
