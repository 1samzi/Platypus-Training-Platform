import { expect, test, devices, type Page } from "@playwright/test";
import { adminSession, createMember, createOrg, PASSWORD, service, totp, uniq } from "../integration/helpers";

// Milestone 3 acceptance: a path with a prerequisite and a practical. The learner is locked out
// until the first course is done, submits evidence, gets a revision request, resubmits, is
// approved and cleared exactly once. The admin filters the dashboard and exports CSV.

async function signInAt(page: Page, entrance: "sales" | "admin", email: string) {
  await page.goto(`/login/${entrance}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const base = {
  objective: "", minutes: 5, video_url: "", require_ack: true, practice_prompt: "", require_practice: false, required: true,
  require_approval: false, rubric: [] as { id: string; text: string }[],
};

test("M3: prerequisite lock, practical revision and approval, clearance, dashboard and CSV", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Runs once: learner on a phone, admin on a desktop.");
  test.setTimeout(240_000);

  const org = await createOrg();
  const { client: api } = await adminSession(org);
  const rep = await createMember(org, "sales");
  const repName = `Morgan ${Date.now()}`;
  await service().from("memberships").update({ display_name: repName }).eq("id", rep.membershipId);

  // Two published courses, built through the same functions the builder uses.
  async function course(title: string, fields: Partial<typeof base>) {
    const id = (await api.rpc("create_course", { p_title: title })).data as string;
    const { data: v } = await api.from("course_versions").select("id").eq("course_id", id).single();
    const lesson = (await api.rpc("add_lesson", { p_version_id: v!.id, p_title: `${title} lesson` })).data as string;
    const { data: l } = await api.from("lessons").select("updated_at").eq("id", lesson).single();
    await api.rpc("save_lesson", { p_lesson_id: lesson, p_fields: { ...base, title: `${title} lesson`, body: "Fixture reading.", ...fields }, p_questions: [], p_expected_updated_at: l!.updated_at });
    expect((await api.rpc("publish_version", { p_version_id: v!.id })).error).toBeNull();
  }
  const first = uniq("Doorstep");
  const practical = uniq("Ride-along");
  await course(first, {});
  await course(practical, { require_approval: true, practice_prompt: "Lead three doors with your lead.", rubric: [{ id: "r1", text: "Asks permission" }, { id: "r2", text: "Respects refusal" }] });

  // ---- Admin (desktop): build, publish and assign the path ----
  const adminUser = await createMember(org, "admin");
  const adminCtx = await browser.newContext({ ...devices["Desktop Chrome"] });
  const admin = await adminCtx.newPage();
  await signInAt(admin, "admin", adminUser.email);
  await admin.getByText("Can’t scan? Enter the key instead").click();
  const secret = (await admin.getByTestId("totp-secret").textContent())!.trim();
  await admin.getByLabel("6-digit code").fill(totp(secret));
  await admin.getByRole("button", { name: "Verify" }).click();
  await expect(admin).toHaveURL(/\/admin$/);

  const pathTitle = uniq("Sales onboarding");
  await admin.goto("/admin/paths");
  await admin.getByLabel("Path title").fill(pathTitle);
  await admin.getByRole("button", { name: "Create path" }).click();
  await expect(admin.getByRole("heading", { name: pathTitle, level: 1 })).toBeVisible();
  for (const t of [first, practical]) {
    await admin.getByLabel("Add a course").selectOption({ label: t });
    await admin.getByRole("button", { name: "Add", exact: true }).click();
    await expect(admin.getByTestId(`path-item-${t}`)).toBeVisible();
  }
  await expect(admin.getByTestId(`path-item-${practical}`)).toContainText(`Unlocks after ${first}`);
  await admin.reload();
  await admin.getByRole("button", { name: "Publish version 1" }).click();
  await expect(admin.getByText(/Published version 1\./)).toBeVisible();
  await admin.getByLabel("Everyone with role").selectOption("sales");
  await admin.getByRole("button", { name: "Assign path" }).click();
  await expect(admin.getByText(/Assigned to 1 person\./)).toBeVisible();

  // ---- Learner (phone): lock, then practical ----
  await signInAt(page, "sales", rep.email);
  await page.waitForURL((u) => u.pathname === "/sales");
  await page.goto("/training");
  await expect(page.getByRole("heading", { name: pathTitle })).toBeVisible();
  await expect(page.getByTestId(`course-${practical}`)).toContainText(`Locked: finish “${first}” to unlock.`);

  await page.getByRole("link", { name: new RegExp(`${first} lesson`) }).click();
  await page.getByRole("button", { name: "I’ve read this lesson" }).click();
  await expect(page.getByText("Lesson complete.")).toBeVisible();

  await page.goto("/training");
  await page.getByRole("link", { name: new RegExp(`${practical} lesson`) }).click();
  await page.getByRole("button", { name: "I’ve read this lesson" }).click();
  await page.getByRole("button", { name: "Go to sign-off" }).click();
  await page.getByLabel("Describe what you did").fill("Led three doors. Asked permission each time.");
  await page.getByRole("button", { name: "Submit for sign-off" }).click();
  await expect(page.getByText(/Submitted \(revision 1\) · waiting for review/)).toBeVisible();

  // ---- Admin: dashboard shows the wait; revision requested ----
  await admin.goto("/admin");
  await expect(admin.getByTestId(`report-${repName}`)).toContainText("Waiting for review");
  await admin.goto("/admin/reviews");
  const card = admin.getByRole("article", { name: new RegExp(repName) });
  await card.getByLabel("Asks permission").check();
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(card.getByText("Tick every checklist item to approve")).toBeVisible();
  await card.getByLabel(/Feedback/).fill("Show how you handled a refusal.");
  await card.getByRole("button", { name: "Request revision" }).click();
  await expect(card.getByText(/Revision requested\. They’ll see your comments\./)).toBeVisible();

  // ---- Learner: sees feedback, resubmits ----
  await page.reload();
  await page.getByRole("tab", { name: "Practice" }).click();
  await expect(page.getByText("Show how you handled a refusal.").first()).toBeVisible();
  await page.getByLabel("Describe what you changed").fill("One homeowner said no; I thanked them and left at once.");
  await page.getByRole("button", { name: "Resubmit for sign-off" }).click();
  await expect(page.getByText(/Submitted \(revision 2\)/)).toBeVisible();
  await page.goto("/sales");
  await expect(page.getByRole("heading", { name: "50% complete" })).toBeVisible();

  // ---- Admin approves: 100% and exactly one clearance ----
  await admin.goto("/admin/reviews");
  const card2 = admin.getByRole("article", { name: new RegExp(repName) });
  await card2.getByLabel("Asks permission").check();
  await card2.getByLabel("Respects refusal").check();
  await card2.getByRole("button", { name: "Approve" }).click();
  await expect(card2.getByText("Approved.")).toBeVisible();

  const { data: clr } = await service().from("clearances").select("id").eq("membership_id", rep.membershipId);
  expect(clr).toHaveLength(1);

  await page.reload();
  await expect(page.getByRole("heading", { name: "100% complete" })).toBeVisible();
  await expect(page.getByText("Field ready").first()).toBeVisible();

  // ---- Dashboard filter and CSV reconcile ----
  await admin.goto("/admin?role=sales&status=cleared");
  await expect(admin.getByTestId(`report-${repName}`)).toContainText("Field ready");
  const visible = await admin.locator("tr[data-testid^='report-']").count();
  const download = admin.waitForEvent("download");
  await admin.getByRole("link", { name: /Export CSV/ }).click();
  const file = await (await download).path();
  const csv = (await import("node:fs")).readFileSync(file!, "utf8");
  const lines = csv.trim().split(/\r\n/);
  expect(lines).toHaveLength(visible + 1);
  expect(csv).toContain(repName);
  expect(csv).toContain("Field ready");

  // Learner history shows both revisions and the clearance.
  await admin.getByTestId(`report-${repName}`).getByRole("link", { name: repName }).click();
  await admin.locator("details", { hasText: practical }).locator("summary").click();
  await expect(admin.getByText(/Sign-off rev 1: revision requested/)).toBeVisible();
  await expect(admin.getByText(/Sign-off rev 2: approved/)).toBeVisible();
  await expect(admin.getByText(/Field ready since/)).toBeVisible();

  await adminCtx.close();
});

test("a learner cannot open the dashboard, reviews or the CSV export", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop");
  const org = await createOrg();
  const rep = await createMember(org, "sales");
  await signInAt(page, "sales", rep.email);
  await page.waitForURL((u) => u.pathname === "/sales");
  expect((await page.goto("/admin/reviews"))?.status()).toBe(403);
  expect((await page.goto("/admin/paths"))?.status()).toBe(403);
  const csv = await page.request.get("/admin/report.csv");
  expect(csv.status()).toBe(403);
});
