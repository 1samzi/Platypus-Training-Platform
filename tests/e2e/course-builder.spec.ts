import { test, expect, devices } from "@playwright/test";
import { createMember, createOrg, PASSWORD, totp, uniq } from "../integration/helpers";
// Regression: the publish checklist updates as the lesson autosaves (no reload needed).
test("an admin builds a lesson and publishes without reloading", async ({ browser }) => {
  test.setTimeout(120_000);
  const org = await createOrg();
  const u = await createMember(org, "admin");
  const ctx = await browser.newContext({ ...devices["Desktop Chrome"] });
  const p = await ctx.newPage();
  await p.goto("/login/admin");
  await p.getByLabel("Email").fill(u.email);
  await p.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await p.getByRole("button", { name: "Sign in" }).click();
  await p.getByText("Can’t scan? Enter the key instead").click();
  const s = (await p.getByTestId("totp-secret").textContent())!.trim();
  await p.getByLabel("6-digit code").fill(totp(s));
  await p.getByRole("button", { name: "Verify" }).click();
  await p.waitForURL(/\/admin$/);
  await p.goto("/admin/courses");
  await p.getByLabel("Course title").fill(uniq("Probe course"));
  await p.getByRole("button", { name: "Create course" }).click();
  await p.waitForURL(/\/admin\/courses\/[0-9a-f-]{36}/);
  await p.getByLabel("New lesson").fill("First lesson");
  await p.getByRole("button", { name: "Add", exact: true }).click();
  await expect(p.getByLabel("Lesson title")).toHaveValue("First lesson");
  const publish = p.getByRole("button", { name: /Publish version 1/ });
  await expect(publish).toBeDisabled();
  await p.getByLabel("Reading").fill("Knock, step back, smile.");
  await expect(p.getByText("All changes saved")).toBeVisible({ timeout: 15_000 });
  await expect(publish).toBeEnabled({ timeout: 10_000 });
  // Typing still works after the refresh.
  await p.getByLabel("Reading").fill("Knock, step back, smile. Then wait.");
  await expect(p.getByText("All changes saved")).toBeVisible({ timeout: 15_000 });
  await expect(p.getByLabel("Reading")).toHaveValue("Knock, step back, smile. Then wait.");
  await publish.click();
  await expect(p.getByText(/Published version 1/).first()).toBeVisible({ timeout: 15_000 });
});
