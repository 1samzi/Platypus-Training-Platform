import { expect, test, devices, type Page } from "@playwright/test";
import { adminSession, createMember, createOrg, PASSWORD, signIn, totp, uniq } from "../integration/helpers";

// Milestone 4 acceptance: an admin publishes a library item and a daily card; a rep finds,
// saves and opens it, sees the daily card and an assignment reminder, and hides verses
// privately. A technician cannot open the sales-only item even by direct URL.

async function signInAt(page: Page, entrance: "sales" | "tech" | "admin", email: string) {
  await page.goto(`/login/${entrance}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("M4: library, daily card, private verse preference and reminders", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const org = await createOrg();
  const { client: api } = await adminSession(org);
  const rep = await createMember(org, "sales");
  const tech = await createMember(org, "tech");

  // ---- Admin (desktop): publish a sales library item and a daily card ----
  const adminUser = await createMember(org, "admin");
  const adminCtx = await browser.newContext({ ...devices["Desktop Chrome"] });
  const admin = await adminCtx.newPage();
  await signInAt(admin, "admin", adminUser.email);
  await admin.getByText("Can’t scan? Enter the key instead").click();
  const secret = (await admin.getByTestId("totp-secret").textContent())!.trim();
  await admin.getByLabel("6-digit code").fill(totp(secret));
  await admin.getByRole("button", { name: "Verify" }).click();
  await expect(admin).toHaveURL(/\/admin$/);

  const title = uniq("Opener script");
  await admin.goto("/admin/library/new");
  await admin.getByLabel("Title").fill(title);
  await admin.getByLabel("Format").selectOption("script");
  await admin.getByLabel("Shelf").selectOption({ label: "Scripts" });
  await admin.getByLabel("Who sees it").selectOption("sales");
  await admin.getByLabel("Takeaway").fill("Step back and pause after your question.");
  await admin.getByLabel("Practice question").fill("Which version gave the listener room to answer?");
  await admin.getByLabel("Status").selectOption("published");
  // Rights must be confirmed first.
  await admin.getByRole("button", { name: "Create item" }).click();
  await expect(admin.getByText("Confirm the rights before publishing.")).toBeVisible();
  await admin.getByLabel("Usage rights").selectOption("owned");
  await admin.getByRole("button", { name: "Create item" }).click();
  await expect(admin.getByText("Item created as published.")).toBeVisible();

  await admin.goto("/admin/daily/new");
  await admin.getByLabel("Theme").fill("Courage");
  await admin.getByLabel(/^Quote/).fill("Give the next door a fresh start.");
  await admin.getByLabel("Daily challenge").fill("Pause after your first question today.");
  await admin.getByLabel("Reference").fill("Psalm 56:3");
  await admin.getByLabel("Status").selectOption("published");
  await admin.getByRole("button", { name: "Create card" }).click();
  await expect(admin.getByText("Card created as published.")).toBeVisible();
  await admin.goto("/admin/daily");
  await expect(admin.getByTestId("daily-card").first()).toContainText("Give the next door a fresh start.");

  // An assignment, so the rep gets a reminder.
  const courseId = (await api.rpc("create_course", { p_title: uniq("Doorstep") })).data as string;
  const { data: v } = await api.from("course_versions").select("id").eq("course_id", courseId).single();
  const lesson = (await api.rpc("add_lesson", { p_version_id: v!.id, p_title: "Fixture lesson" })).data as string;
  const { data: l } = await api.from("lessons").select("updated_at").eq("id", lesson).single();
  await api.rpc("save_lesson", {
    p_lesson_id: lesson,
    p_fields: { title: "Fixture lesson", objective: "", minutes: 5, body: "Fixture reading.", video_url: "", require_ack: true, practice_prompt: "", require_practice: false, required: true, require_approval: false, rubric: [] },
    p_questions: [], p_expected_updated_at: l!.updated_at,
  });
  expect((await api.rpc("publish_version", { p_version_id: v!.id })).error).toBeNull();
  await api.rpc("assign_course", { p_course_id: courseId, p_membership_ids: [rep.membershipId], p_due_at: null });

  // ---- Rep (this project's device) ----
  await signInAt(page, "sales", rep.email);
  await expect(page).toHaveURL(/:\d+\/sales$/);
  await expect(page.getByTestId("daily-card")).toContainText("Give the next door a fresh start.");
  await expect(page.getByTestId("daily-verse")).toContainText("Psalm 56:3");
  await expect(page.getByRole("heading", { name: "Updates" })).toBeVisible();
  await expect(page.getByTestId("notification-assigned")).toBeVisible();

  await page.goto("/library?q=pause");
  await expect(page.getByTestId(`resource-${title}`)).toBeVisible();
  await page.getByTestId(`resource-${title}`).getByRole("button", { name: /Save/ }).click();
  await expect(page.getByTestId(`resource-${title}`).getByRole("button", { name: /Saved/ })).toBeVisible();
  await page.goto("/library?saved=1");
  await expect(page.getByTestId(`resource-${title}`)).toBeVisible();
  await page.getByTestId(`resource-${title}`).getByRole("link", { name: `Open ${title}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  await expect(page.getByText("Which version gave the listener room to answer?")).toBeVisible();
  const itemUrl = page.url();

  // Hide verses: private, and the card stays.
  await page.goto("/settings");
  await page.getByLabel("Show a Bible verse with the daily card").uncheck();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Daily verses are hidden.")).toBeVisible();
  await page.goto("/sales");
  await expect(page.getByTestId("daily-card")).toContainText("Give the next door a fresh start.");
  await expect(page.getByTestId("daily-verse")).toHaveCount(0);

  // Open the reminder: it is marked read.
  await page.goto("/notifications");
  await page.getByTestId("notification-assigned").getByRole("button").click();
  await expect(page).toHaveURL(/\/training/);
  const repApi = await signIn(rep.email);
  expect((await repApi.from("notifications").select("read_at").single()).data!.read_at).not.toBeNull();

  // ---- Technician cannot open the sales-only item, even by URL ----
  const techCtx = await browser.newContext();
  const techPage = await techCtx.newPage();
  await signInAt(techPage, "tech", tech.email);
  await expect(techPage).toHaveURL(/:\d+\/tech$/);
  const res = await techPage.goto(itemUrl);
  expect(res?.status()).toBe(404);
  await techPage.goto("/library");
  await expect(techPage.getByTestId(`resource-${title}`)).toHaveCount(0);

  await adminCtx.close();
  await techCtx.close();
});
