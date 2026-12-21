import { devices, expect, test } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminSession, createMember, createOrg, PASSWORD, service, signIn, totp, uniq } from "../integration/helpers";

// The admin dashboard panels (D-049), filled from real records. Fictional fixtures only.
const base = {
  objective: "", body: "Fixture reading.", video_url: "", minutes: 10, require_ack: true,
  practice_prompt: "", require_practice: false, required: true, require_approval: false, rubric: [],
};
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

async function makeCourse(admin: SupabaseClient, title: string, quiz: boolean) {
  const id = (await admin.rpc("create_course", { p_title: title })).data as string;
  const { data: v } = await admin.from("course_versions").select("id").eq("course_id", id).single();
  const lesson = (await admin.rpc("add_lesson", { p_version_id: v!.id, p_title: `${title} lesson` })).data as string;
  const { data: l } = await admin.from("lessons").select("updated_at").eq("id", lesson).single();
  const questions = quiz
    ? [{ prompt: "Fixture question?", points: 1, options: [{ id: "a", text: "Wrong" }, { id: "b", text: "Right" }], correct_option_id: "b", explanation: "" }]
    : [];
  expect((await admin.rpc("save_lesson", { p_lesson_id: lesson, p_fields: { ...base, title: `${title} lesson` }, p_questions: questions, p_expected_updated_at: l!.updated_at })).error).toBeNull();
  expect((await admin.rpc("publish_version", { p_version_id: v!.id })).error).toBeNull();
  return id;
}

test("the dashboard shows who needs attention, activity, stages, cohorts and quizzes", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Runs once; also checks a phone-sized page.");
  test.setTimeout(120_000);
  const org = await createOrg();
  const { client: api } = await adminSession(org);
  const db = service();
  const names = ["Avery Late", "Jordan Quiz", "Sam Quiet", "Casey New", "Riley Soon"];
  const people = [];
  for (const [i, name] of names.entries()) {
    const m = await createMember(org, i % 2 ? "tech" : "sales");
    await db.from("memberships").update({ display_name: name }).eq("id", m.membershipId);
    people.push(m);
  }
  const [late, quiz, quiet, , soon] = people as [typeof people[0], typeof people[0], typeof people[0], typeof people[0], typeof people[0]];
  const cohort = (await db.from("cohorts").insert({ org_id: org, label: "Dashboard cohort" }).select("id").single()).data!.id;
  await db.from("cohort_members").insert(people.slice(0, 3).map((m) => ({ org_id: org, cohort_id: cohort, membership_id: m.membershipId })));

  const course = await makeCourse(api, uniq("Doorstep"), true);
  const { data: version } = await api.from("course_versions").select("id").eq("course_id", course).single();
  const assigned = await api.rpc("assign_course", { p_course_id: course, p_membership_ids: [late, quiz, quiet, soon].map((m) => m.membershipId), p_due_at: null });
  expect(assigned.error, version?.id).toBeNull();
  await db.from("enrollments").update({ assigned_at: ago(20), due_at: ago(3) }).eq("membership_id", late.membershipId);
  await db.from("enrollments").update({ assigned_at: ago(20) }).eq("membership_id", quiet.membershipId);
  await db.from("enrollments").update({ due_at: ago(-2) }).eq("membership_id", soon.membershipId);

  // One learner reads the lesson and misses the quiz.
  const quizC = await signIn(quiz.email);
  const { data: req } = await quizC.from("requirements").select("id, lesson_id").single();
  await quizC.rpc("update_progress", { p_requirement_id: req!.id, p_acknowledge: true, p_practice_done: false, p_position_seconds: null });
  await db.from("attempts").insert({ org_id: org, requirement_id: req!.id, membership_id: quiz.membershipId, request_key: crypto.randomUUID(), answers: {}, score_points: 0, max_points: 1, passed: false });

  const adminUser = await createMember(org, "admin");
  await page.goto("/login/admin");
  await page.getByLabel("Email").fill(adminUser.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByText("Can’t scan? Enter the key instead").click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  const attention = page.getByTestId("attention");
  await expect(attention.getByRole("listitem")).toHaveCount(4);
  await expect(attention.getByRole("listitem").nth(0)).toContainText("Avery Late");
  await expect(attention.getByRole("listitem").nth(0)).toContainText("Overdue by 3 days");
  await expect(attention.getByRole("listitem").nth(1)).toContainText("Quiz not passed after 1 try");
  await expect(attention.getByRole("listitem").nth(2)).toContainText("Not started, assigned 20 days ago");
  await expect(attention.getByRole("listitem").nth(3)).toContainText("No training assigned");

  await expect(page.getByTestId("review-queue")).toContainText("Nothing is waiting for you.");
  await expect(page.getByTestId("activity")).toContainText("1 person trained in the last 7 days");
  await expect(page.getByTestId("activity-bar")).toHaveCount(14);
  await expect(page.getByTestId("activity-bar").last()).toHaveAttribute("data-people", "1");
  await expect(page.getByTestId("cohort-progress")).toContainText("Dashboard cohort");
  await expect(page.getByTestId("hard-quizzes")).toContainText("1 of 1");
  await expect(page.getByTestId("due-soon")).toContainText("Riley Soon");
  await page.screenshot({ path: testInfo.outputPath("dashboard-desktop.png"), fullPage: true });

  // A stage opens the team table already filtered.
  await page.getByTestId("stages").getByRole("link", { name: /Unassigned/ }).click();
  await expect(page).toHaveURL(/status=unassigned/);
  await expect(page.getByTestId("report-Casey New")).toBeVisible();
  await expect(page.getByTestId("report-Avery Late")).toHaveCount(0);

  // Nothing spills sideways on a phone.
  const phone = await browser.newContext({ ...devices["Pixel 7"], storageState: await page.context().storageState() });
  const small = await phone.newPage();
  await small.goto("/admin");
  await expect(small.getByTestId("attention")).toBeVisible();
  expect(await small.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await small.screenshot({ path: testInfo.outputPath("dashboard-phone.png"), fullPage: true });
  await phone.close();
});
