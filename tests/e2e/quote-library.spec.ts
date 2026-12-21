import { expect, test, devices } from "@playwright/test";
import { createMember, createOrg, PASSWORD, service, totp } from "../integration/helpers";

// RC-4: the daily card comes from the quote library with no admin work; an admin can search the
// library, turn a quote off, and still set a dated card. Fictional quotes only.
test("quote library: automatic daily card, search and turning a quote off", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const org = await createOrg();
  const quotes = Array.from({ length: 25 }, (_, i) => ({
    code: `LIB-E${i}`, theme: i % 2 ? "Courage" : "Service", quote: `Fixture takeaway number ${i + 1}.`,
    verse_reference: `Fixture ${i + 1}:1`, verse_text: `Fixture verse ${i + 1}.`, translation: "FIX",
  }));
  expect((await service().rpc("import_quote_library", { p_org: org, p_quotes: quotes, p_source: "Fixture" })).error).toBeNull();

  const rep = await createMember(org, "sales");
  await page.goto("/login/sales");
  await page.getByLabel("Email").fill(rep.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("daily-card")).toContainText(/Fixture takeaway number \d+\./);
  await expect(page.getByTestId("daily-verse")).toContainText(/Fixture verse \d+\./);
  const today = (await page.getByTestId("daily-card").textContent())!.match(/Fixture takeaway number \d+\./)![0];
  await page.reload();
  await expect(page.getByTestId("daily-card")).toContainText(today);

  const adminUser = await createMember(org, "admin");
  const ctx = await browser.newContext({ ...devices["Desktop Chrome"] });
  const admin = await ctx.newPage();
  await admin.goto("/login/admin");
  await admin.getByLabel("Email").fill(adminUser.email);
  await admin.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await admin.getByText("Can’t scan? Enter the key instead").click();
  await admin.getByLabel("6-digit code").fill(totp((await admin.getByTestId("totp-secret").textContent())!.trim()));
  await admin.getByRole("button", { name: "Verify" }).click();
  await expect(admin).toHaveURL(/\/admin$/);

  await admin.goto("/admin/daily");
  await expect(admin.getByTestId("daily-card").first()).toContainText(today);
  await expect(admin.getByText("25 of 25 quotes on.")).toBeVisible();
  await admin.getByRole("link", { name: "Next →" }).click();
  await expect(admin.getByTestId("library-quote")).toHaveCount(5);

  await admin.getByLabel("Search").fill(today);
  await admin.getByRole("button", { name: "Find" }).click();
  await expect(admin.getByTestId("library-quote")).toHaveCount(1);
  await admin.getByRole("button", { name: /^Turn off/ }).click();
  await expect(admin.getByText("24 of 25 quotes on.")).toBeVisible();
  await expect(admin.getByRole("button", { name: /^Turn on/ })).toBeVisible();

  // Today's card moves on to another quote straight away.
  await page.reload();
  await expect(page.getByTestId("daily-card")).toContainText(/Fixture takeaway number \d+\./);
  await expect(page.getByTestId("daily-card")).not.toContainText(today);

  // With a library, a new card is always for a date.
  await admin.goto("/admin/daily/new");
  await expect(admin.getByLabel("Date (Calgary)")).toBeVisible();
  await expect(admin.getByText("In the rotation")).toHaveCount(0);
  await ctx.close();
});
