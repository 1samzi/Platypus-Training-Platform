import { devices, test } from "@playwright/test";
import { adminSession, createMember, createOrg, PASSWORD, service, totp } from "../integration/helpers";

// Visual capture of Milestone 2 screens (run with SCREENS_DIR set). Not part of the normal suite.
test.skip(!process.env.SCREENS_DIR, "set SCREENS_DIR to capture screenshots");

test("capture M2 screens", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const dir = process.env.SCREENS_DIR!;
  const tag = info.project.name;
  const org = await createOrg();
  const { client } = await adminSession(org);
  const rep = await createMember(org, "sales");
  await service().from("memberships").update({ display_name: "Riley Park" }).eq("id", rep.membershipId);

  const courseId = (await client.rpc("create_course", { p_title: "Body Language" })).data as string;
  const { data: v } = await client.from("course_versions").select("id").eq("course_id", courseId).single();
  const titles = ["Reading the doorstep", "Open posture", "Mirroring", "Handling a closed door"];
  for (const [i, title] of titles.entries()) {
    const id = (await client.rpc("add_lesson", { p_version_id: v!.id, p_title: title })).data as string;
    const { data: l } = await client.from("lessons").select("updated_at").eq("id", id).single();
    await client.rpc("save_lesson", {
      p_lesson_id: id,
      p_expected_updated_at: l!.updated_at,
      p_fields: {
        title, objective: "Read and respond to body language at the door.", minutes: 6 + i,
        body: "## What to watch\n\nNotice the homeowner's hands and stance before you speak.\n\n- Keep your palms visible\n- Stand at an angle, not square on\n- Give a full step of space",
        video_url: "", require_ack: true, practice_prompt: "Role-play three door openings with a teammate.", require_practice: false, required: true,
      },
      p_questions: i === 0 ? Array.from({ length: 5 }, (_, q) => ({
        prompt: `Sample question ${q + 1}: what does this signal mean?`, points: 1,
        options: [{ id: "a", text: "They are open to talking" }, { id: "b", text: "They want space" }, { id: "c", text: "Nothing" }],
        correct_option_id: "b", explanation: "Sample explanation.",
      })) : [],
    });
  }
  await client.rpc("publish_version", { p_version_id: v!.id });
  await client.rpc("assign_course", { p_course_id: courseId, p_membership_ids: [rep.membershipId], p_due_at: new Date(Date.now() + 10 * 86400_000).toISOString() });

  // Rep
  await page.goto("/login/sales");
  await page.getByLabel("Email").fill(rep.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => u.pathname === "/sales");
  await page.screenshot({ path: `${dir}/${tag}-m2-home.png`, fullPage: true });
  await page.goto("/training");
  await page.screenshot({ path: `${dir}/${tag}-m2-training.png`, fullPage: true });
  await page.getByRole("link", { name: /Reading the doorstep/ }).click();
  await page.getByRole("heading", { name: "Reading the doorstep", level: 1 }).waitFor();
  await page.screenshot({ path: `${dir}/${tag}-m2-lesson.png`, fullPage: true });
  await page.getByRole("button", { name: "I’ve read this lesson" }).click();
  await page.getByRole("button", { name: "Take the quiz" }).click();
  const groups = page.getByRole("group");
  for (let q = 0; q < 5; q++) await groups.nth(q).getByLabel(q < 3 ? "They want space" : "Nothing").check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await page.getByText(/Not passed yet/).waitFor();
  await page.screenshot({ path: `${dir}/${tag}-m2-quiz-fail.png`, fullPage: true });

  if (tag !== "desktop") return;
  // Admin builder (desktop only)
  const admin2 = await createMember(org, "admin");
  const ctx = await browser.newContext({ ...devices["Desktop Chrome"] });
  const a = await ctx.newPage();
  await a.goto("/login/admin");
  await a.getByLabel("Email").fill(admin2.email);
  await a.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await a.getByRole("button", { name: "Sign in" }).click();
  await a.getByText("Can’t scan? Enter the key instead").click();
  const secret = (await a.getByTestId("totp-secret").textContent())!.trim();
  await a.getByLabel("6-digit code").fill(totp(secret));
  await a.getByRole("button", { name: "Verify" }).click();
  await a.waitForURL(/\/admin$/);
  await a.goto(`/admin/courses/${courseId}`);
  await a.getByRole("button", { name: "Edit as version 2" }).click();
  await a.getByTestId("save-status").waitFor();
  await a.screenshot({ path: `${dir}/${tag}-m2-builder.png`, fullPage: true });
  await a.goto(`/admin/courses/${courseId}?view=progress`);
  await a.locator("details summary").first().click();
  await a.screenshot({ path: `${dir}/${tag}-m2-admin-progress.png`, fullPage: true });
  await ctx.close();
});
