import { devices, test } from "@playwright/test";
import { adminSession, createMember, createOrg, PASSWORD, service, totp } from "../integration/helpers";

// Visual capture of Milestone 3 screens (run with SCREENS_DIR set). Not part of the normal suite.
test.skip(!process.env.SCREENS_DIR, "set SCREENS_DIR to capture screenshots");

const base = { objective: "Show the skill.", minutes: 10, video_url: "", require_ack: true, practice_prompt: "", require_practice: false, required: true, require_approval: false, rubric: [] as { id: string; text: string }[] };

test("capture M3 screens", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "phone");
  test.setTimeout(180_000);
  const dir = process.env.SCREENS_DIR!;
  const org = await createOrg();
  const { client: api } = await adminSession(org);
  const names = ["Avery Chen", "Jordan Patel", "Sam Okafor"];
  const reps = [];
  for (const n of names) {
    const r = await createMember(org, "sales");
    await service().from("memberships").update({ display_name: n }).eq("id", r.membershipId);
    reps.push(r);
  }
  const titles = ["Welcome to Platypus", "Body language", "Ride-along sign-off"];
  const ids: string[] = [];
  for (const [i, t] of titles.entries()) {
    const id = (await api.rpc("create_course", { p_title: t })).data as string;
    const { data: v } = await api.from("course_versions").select("id").eq("course_id", id).single();
    const l = (await api.rpc("add_lesson", { p_version_id: v!.id, p_title: t })).data as string;
    const { data: lr } = await api.from("lessons").select("updated_at").eq("id", l).single();
    await api.rpc("save_lesson", { p_lesson_id: l, p_expected_updated_at: lr!.updated_at, p_questions: [], p_fields: {
      ...base, title: t, body: "Read this before your shift.",
      ...(i === 2 ? { require_approval: true, practice_prompt: "Lead three doors with your lead watching.", rubric: [{ id: "r1", text: "Introduces self and company" }, { id: "r2", text: "Respects a no" }] } : {}),
    } });
    await api.rpc("publish_version", { p_version_id: v!.id });
    ids.push(id);
  }
  const pathId = (await api.rpc("create_path", { p_title: "Sales onboarding" })).data as string;
  const { data: pv } = await api.from("path_versions").select("id").eq("path_id", pathId).single();
  for (const id of ids) await api.rpc("add_path_item", { p_version_id: pv!.id, p_course_id: id });
  await api.rpc("publish_path", { p_version_id: pv!.id });
  await api.rpc("assign_path", { p_path_id: pathId, p_membership_ids: [], p_role: "sales", p_cohort_id: null, p_due_at: new Date(Date.now() + 9 * 86400_000).toISOString() });

  // Rep: first course done, viewing training (practical locked behind course 2).
  await page.goto("/login/sales");
  await page.getByLabel("Email").fill(reps[0]!.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => u.pathname === "/sales");
  await page.goto("/training");
  await page.getByRole("link", { name: /Welcome to Platypus/ }).first().click();
  await page.getByRole("button", { name: "I’ve read this lesson" }).click();
  await page.getByText("Lesson complete.").waitFor();
  await page.goto("/training");
  await page.screenshot({ path: `${dir}/phone-m3-training.png`, fullPage: true });
  await page.getByRole("link", { name: /Body language/ }).first().click();
  await page.getByRole("button", { name: "I’ve read this lesson" }).click();
  await page.getByText("Lesson complete.").waitFor();
  await page.goto("/training");
  await page.getByRole("link", { name: /Ride-along sign-off/ }).first().click();
  await page.getByRole("button", { name: "I’ve read this lesson" }).click();
  await page.getByRole("button", { name: "Go to sign-off" }).click();
  await page.getByLabel("Describe what you did").fill("Led four doors with my lead. Paused after each no.");
  await page.getByRole("button", { name: "Submit for sign-off" }).click();
  await page.getByText(/waiting for review/).first().waitFor();
  await page.screenshot({ path: `${dir}/phone-m3-signoff.png`, fullPage: true });

  // Admin on desktop
  const admin = await createMember(org, "admin");
  const ctx = await browser.newContext({ ...devices["Desktop Chrome"] });
  const a = await ctx.newPage();
  await a.goto("/login/admin");
  await a.getByLabel("Email").fill(admin.email);
  await a.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await a.getByRole("button", { name: "Sign in" }).click();
  await a.getByText("Can’t scan? Enter the key instead").click();
  const secret = (await a.getByTestId("totp-secret").textContent())!.trim();
  await a.getByLabel("6-digit code").fill(totp(secret));
  await a.getByRole("button", { name: "Verify" }).click();
  await a.waitForURL(/\/admin$/);
  await a.screenshot({ path: `${dir}/desktop-m3-dashboard.png`, fullPage: true });
  await a.goto("/admin/reviews");
  await a.screenshot({ path: `${dir}/desktop-m3-reviews.png`, fullPage: true });
  await a.goto(`/admin/paths/${pathId}`);
  await a.screenshot({ path: `${dir}/desktop-m3-path.png`, fullPage: true });
  await ctx.close();
});
