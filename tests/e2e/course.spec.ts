import { expect, test, devices, type Page } from "@playwright/test";
import { createMember, createOrg, PASSWORD, service, totp } from "../integration/helpers";

// Milestone 2 acceptance: an admin builds and publishes a course, assigns it, and a rep
// completes it on a phone (fail → feedback → retry → pass), then resumes on a computer.
// All course content here is fictional fixture text, never real assessment answers.

const CORRECT = ["Open palms", "Step back", "Eye level", "Pause", "Smile"];
const WRONG = ["Crossed arms", "Lean in", "Look down", "Rush", "Frown"];
const EXPLANATION = "Fixture explanation";

async function signInAt(page: Page, entrance: "sales" | "admin", email: string) {
  await page.goto(`/login/${entrance}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function waitSaved(page: Page) {
  await expect(page.getByTestId("save-status")).toHaveText(/All changes saved/, { timeout: 15_000 });
}

test("M2: build, publish, assign, fail, retry, pass, resume on another device, admin sees attempts", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Runs once: the rep uses a phone, the admin a desktop.");
  test.setTimeout(240_000);

  const org = await createOrg();
  const adminUser = await createMember(org, "admin");
  const repUser = await createMember(org, "sales");
  const repName = `Riley ${Date.now()}`;
  await service().from("memberships").update({ display_name: repName }).eq("id", repUser.membershipId);
  const courseTitle = `Body Language ${Date.now()}`;

  // ---- Admin on desktop: MFA, build, publish, assign ----
  const adminCtx = await browser.newContext({ ...devices["Desktop Chrome"] });
  const admin = await adminCtx.newPage();
  await signInAt(admin, "admin", adminUser.email);
  await expect(admin).toHaveURL(/\/mfa/);
  await admin.getByText("Can’t scan? Enter the key instead").click();
  const secret = (await admin.getByTestId("totp-secret").textContent())!.trim();
  await admin.getByLabel("6-digit code").fill(totp(secret));
  await admin.getByRole("button", { name: "Verify" }).click();
  await expect(admin).toHaveURL(/\/admin$/);

  await admin.getByRole("link", { name: "Courses" }).first().click();
  await admin.getByLabel("Course title").fill(courseTitle);
  await admin.getByRole("button", { name: "Create course" }).click();
  await expect(admin.getByRole("heading", { name: courseTitle, level: 1 })).toBeVisible();

  // Lesson 1: reading + 5-question quiz.
  await admin.getByLabel("New lesson").fill("Reading the doorstep");
  await admin.getByRole("button", { name: "Add", exact: true }).click();
  await expect(admin).toHaveURL(/lesson=/);
  await admin.getByRole("textbox", { name: "Reading" }).fill("Watch the homeowner's hands.\n\n- Keep your palms open\n- Give space");
  await admin.getByLabel("Goal (one sentence)").fill("Read and respond to body language at the door.");
  for (let i = 0; i < 5; i++) {
    await admin.getByRole("button", { name: "Add question" }).click();
    const q = admin.getByRole("group", { name: `Question ${i + 1}` });
    await q.getByLabel("Question", { exact: true }).fill(`Fixture question ${i + 1}?`);
    await q.getByRole("textbox", { name: "Option 1" }).fill(WRONG[i]!);
    await q.getByRole("textbox", { name: "Option 2" }).fill(CORRECT[i]!);
    await q.getByLabel("Option 2 is correct").check();
    await q.getByLabel(/Explanation/).fill(`${EXPLANATION} ${i + 1}`);
  }
  await waitSaved(admin);

  // Lesson 2: reading only.
  await admin.getByLabel("New lesson").fill("Closing the conversation");
  await admin.getByRole("button", { name: "Add", exact: true }).click();
  await expect(admin.getByLabel("Lesson title")).toHaveValue("Closing the conversation");
  await admin.getByRole("textbox", { name: "Reading" }).fill("Thank them and leave a card.");
  await waitSaved(admin);

  await admin.reload();
  await admin.getByRole("button", { name: "Publish version 1" }).click();
  await expect(admin.getByText(/Published version 1\. New assignments get this version/)).toBeVisible();
  await admin.getByRole("checkbox", { name: new RegExp(repName) }).check();
  await admin.getByLabel(/Due date/).fill("2099-01-15");
  await admin.getByRole("button", { name: "Assign course" }).click();
  await expect(admin.getByText("Assigned to 1 person.")).toBeVisible();

  // ---- Rep on phone ----
  await signInAt(page, "sales", repUser.email);
  await page.waitForURL((u) => u.pathname === "/sales");
  await expect(page.getByRole("heading", { name: "0% complete" })).toBeVisible();
  await expect(page.getByText(/next due/)).toBeVisible();
  await page.getByTestId("resume").click();
  await expect(page.getByRole("heading", { name: "Reading the doorstep", level: 1 })).toBeVisible();

  // The page the learner receives never contains answer keys or explanations.
  const html = await page.content();
  expect(html).not.toContain(EXPLANATION);
  expect(html).not.toMatch(/correct_option_id/);

  await page.getByRole("button", { name: "I’ve read this lesson" }).click();
  await page.getByRole("button", { name: "Take the quiz" }).click();

  // Attempt 1: 3 of 5 → not passed, no explanations shown.
  for (let i = 0; i < 5; i++) await page.getByLabel(i < 3 ? CORRECT[i]! : WRONG[i]!).check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByText(/3 of 5 correct \(60%\).*Not passed yet/)).toBeVisible();
  await expect(page.getByText("Not correct.").first()).toBeVisible();
  await expect(page.getByText(EXPLANATION)).toHaveCount(0);

  // Attempt 2: 4 of 5 → passed (80%), lesson complete.
  await page.getByRole("button", { name: "Try again" }).click();
  for (let i = 0; i < 5; i++) await page.getByLabel(i < 4 ? CORRECT[i]! : WRONG[i]!).check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByText(/4 of 5 correct \(80%\).*Passed/)).toBeVisible();
  await expect(page.getByText(`${EXPLANATION} 1`)).toBeVisible();
  await expect(page.getByText("Lesson complete.")).toBeVisible();

  // Start lesson 2 on the phone without finishing it.
  await page.getByRole("link", { name: "Next lesson" }).click();
  await expect(page.getByRole("heading", { name: "Closing the conversation", level: 1 })).toBeVisible();

  await page.goto("/sales");
  await expect(page.getByRole("heading", { name: "50% complete" })).toBeVisible();

  // ---- Same rep on a computer: resume where they left off ----
  const desk = await browser.newContext({ ...devices["Desktop Chrome"] });
  const computer = await desk.newPage();
  await signInAt(computer, "sales", repUser.email);
  await computer.waitForURL((u) => u.pathname === "/sales");
  await expect(computer.getByTestId("resume")).toContainText("Resume");
  await expect(computer.getByTestId("resume")).toContainText("Closing the conversation");
  await computer.getByTestId("resume").click();
  await computer.getByRole("button", { name: "I’ve read this lesson" }).click();
  await expect(computer.getByText("Lesson complete.")).toBeVisible();
  await computer.goto("/progress");
  await expect(computer.getByRole("heading", { name: "100% of required lessons complete" })).toBeVisible();

  // ---- Admin sees progress and both attempts ----
  await admin.getByRole("link", { name: "Learner progress" }).click();
  const row = admin.locator("details", { hasText: repName });
  await expect(row).toContainText("100%");
  await row.locator("summary").click();
  await expect(row).toContainText("#1: 3/5");
  await expect(row).toContainText("#2: 4/5");

  // Published content is locked; editing creates a new draft.
  await admin.getByRole("link", { name: "Build" }).click();
  await expect(admin.getByRole("button", { name: "Edit as version 2" })).toBeVisible();

  await desk.close();
  await adminCtx.close();
});

test("a learner cannot open another person's lesson or an admin course page", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop");
  const org = await createOrg();
  const rep = await createMember(org, "sales");
  await signInAt(page, "sales", rep.email);
  await page.waitForURL((u) => u.pathname === "/sales");
  const res = await page.goto("/lesson/00000000-0000-4000-8000-000000000000");
  expect(res?.status()).toBe(404);
  const admin = await page.goto("/admin/courses");
  expect(admin?.status()).toBe(403);
});
