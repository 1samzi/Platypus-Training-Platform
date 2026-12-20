import { test, expect, devices, type Browser } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createMember, createOrg, PASSWORD, totp } from "../integration/helpers";

async function signInAdmin(browser: Browser, orgId: string) {
  const u = await createMember(orgId, "admin");
  const ctx = await browser.newContext({ ...devices["Desktop Chrome"], acceptDownloads: true });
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
  return p;
}

test("an admin downloads the Word template and imports it as a draft course", async ({ browser }) => {
  test.setTimeout(120_000);
  const org = await createOrg();
  const p = await signInAdmin(browser, org);
  await p.goto("/admin/courses");
  await p.getByRole("link", { name: "Import from Word" }).click();
  await expect(p.getByRole("heading", { name: "Import from Word" })).toBeVisible();

  const [download] = await Promise.all([p.waitForEvent("download"), p.getByRole("link", { name: "Download template with example" }).click()]);
  expect(download.suggestedFilename()).toBe("platypus-course-template.docx");
  const bytes = readFileSync((await download.path())!);

  // A file that isn't Word is refused with nothing saved.
  await p.getByLabel(/Filled-in template/).setInputFiles({ name: "course.docx", mimeType: "application/octet-stream", buffer: Buffer.from("not a zip") });
  await p.getByRole("button", { name: "Import as a draft course" }).click();
  await expect(p.getByTestId("import-problems")).toContainText("isn’t a Word file");

  await p.getByLabel(/Filled-in template/).setInputFiles({ name: "my-course.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: bytes });
  await p.getByRole("button", { name: "Import as a draft course" }).click();
  await p.waitForURL(/\/admin\/courses\/[0-9a-f-]{36}\?imported=2/);
  await expect(p.getByText("Imported 2 lessons as a draft.")).toBeVisible();
  await expect(p.getByRole("heading", { name: "Door-to-door basics" })).toBeVisible();
  await expect(p.getByText("Opener role-play sign-off").first()).toBeVisible();
  await expect(p.getByRole("button", { name: /Publish version 1/ })).toBeEnabled();
});

test("signed-out visitors cannot download the template", async ({ request }) => {
  const res = await request.get("/admin/courses/import/template", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers().location).toMatch(/\/login/);
});
