import { expect, test, type Page } from "@playwright/test";
import { createMember, createOrg, PASSWORD, totp } from "../integration/helpers";

async function signInAt(page: Page, entrance: "sales" | "tech" | "admin", email: string, password = PASSWORD) {
  await page.goto(`/login/${entrance}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function passMfaEnrollment(page: Page) {
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByText("Can’t scan? Enter the key instead").click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test("unauthenticated visitors are sent to sign in", async ({ page }) => {
  await page.goto("/sales");
  await expect(page).toHaveURL(/\/login\?next=%2Fsales/);
  await expect(page.getByRole("heading", { name: "Platypus Academy" })).toBeVisible();
});

test("login offers three labelled entrances", async ({ page }) => {
  await page.goto("/login");
  for (const name of ["Sales reps", "Technicians", "Admins"]) {
    await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  }
});

test("full lifecycle: admin MFA, invite, accept, role routing, deactivation", async ({ page, browser }) => {
  const org = await createOrg();
  const admin = await createMember(org, "admin");

  // Admin must set up MFA before reaching /admin.
  await signInAt(page, "admin", admin.email);
  await passMfaEnrollment(page);
  await expect(page.getByRole("heading", { name: "Admin dashboard" })).toBeVisible();

  // Invite a sales rep.
  const repEmail = `rep-${Date.now()}@test.platypus.local`;
  await page.goto("/admin/people");
  const inviteForm = page.getByRole("region", { name: "Invite a person" });
  await inviteForm.getByLabel("Name", { exact: true }).fill("Jordan Lee");
  await inviteForm.getByLabel("Email", { exact: true }).fill(repEmail);
  await inviteForm.getByLabel("Role", { exact: true }).selectOption("sales");
  await inviteForm.getByRole("button", { name: "Create invitation" }).click();
  const link = await inviteForm.getByLabel(/Invitation link/).inputValue();
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);

  // The rep accepts in a separate browser context.
  const repContext = await browser.newContext();
  const rep = await repContext.newPage();
  await rep.goto(link);
  await expect(rep.getByRole("heading", { name: "Welcome, Jordan." })).toBeVisible();
  await rep.getByLabel("Password", { exact: true }).fill("Doorstep-2027");
  await rep.getByLabel("Confirm password").fill("Doorstep-2027");
  await rep.getByRole("button", { name: "Create account" }).click();
  await expect(rep).toHaveURL(/\/sales\?welcome=1/);
  await expect(rep.getByText("No training assigned").first()).toBeVisible();

  // The link is single-use.
  const replay = await browser.newPage();
  await replay.goto(link);
  await expect(replay.getByRole("heading", { name: "This invitation can’t be used" })).toBeVisible();
  await replay.close();

  // A learner cannot open admin pages and is kept in their own area.
  const forbidden = await rep.goto("/admin/people");
  expect(forbidden?.status()).toBe(403);
  await expect(rep.getByRole("heading", { name: "You don’t have access to this page" })).toBeVisible();
  await rep.goto("/tech");
  await expect(rep).toHaveURL(/\/sales$/);

  // Admin deactivates the rep; the rep's next request is signed out.
  await page.reload();
  page.once("dialog", (d) => d.accept());
  await page.getByTestId(`member-${repEmail}`).getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByTestId(`member-${repEmail}`).getByText("Deactivated")).toBeVisible();

  await rep.goto("/sales");
  await expect(rep).toHaveURL(/\/login(\?|$)/);

  // And cannot sign back in.
  await signInAt(rep, "sales", repEmail, "Doorstep-2027");
  await expect(rep.getByRole("alert")).toBeVisible();
  await expect(rep).toHaveURL(/\/login\/sales/);
  await repContext.close();
});

test("a mistaken entrance redirects to the stored role's home", async ({ page }) => {
  const org = await createOrg();
  const tech = await createMember(org, "tech");
  await signInAt(page, "sales", tech.email);
  await expect(page).toHaveURL(/\/tech\?entrance=sales/);
  await expect(page.getByText(/You used the Sales rep sign-in/)).toBeVisible();
});

test("an admin without MFA cannot reach admin pages", async ({ page }) => {
  const org = await createOrg();
  const admin = await createMember(org, "admin");
  await signInAt(page, "admin", admin.email);
  await expect(page).toHaveURL(/\/mfa/);
  await page.goto("/admin/people");
  await expect(page).toHaveURL(/\/mfa/);
});

test("invalid invitation links are refused", async ({ page }) => {
  await page.goto("/invite/" + "x".repeat(43));
  await expect(page.getByRole("heading", { name: "This invitation can’t be used" })).toBeVisible();
});

test("remember this device keeps the session for 30 days; otherwise it ends with the browser", async ({ page, browser }) => {
  const org = await createOrg();
  const rep = await createMember(org, "sales");

  // Not remembered: auth cookies are browser-session cookies.
  await signInAt(page, "sales", rep.email);
  await page.waitForURL((u) => u.pathname === "/sales");
  const sessionCookies = (await page.context().cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(sessionCookies.length).toBeGreaterThan(0);
  expect(sessionCookies.every((c) => c.expires === -1)).toBe(true);

  // Remembered: auth cookies expire in ~30 days.
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.goto("/login/sales");
  await p2.getByLabel("Email").fill(rep.email);
  await p2.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await p2.getByLabel(/Keep me signed in/).check();
  await p2.getByRole("button", { name: "Sign in" }).click();
  await p2.waitForURL((u) => u.pathname === "/sales");
  const days = (s: number) => (s * 1000 - Date.now()) / 86_400_000;
  const remembered = (await ctx.cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(remembered.length).toBeGreaterThan(0);
  for (const c of remembered) {
    expect(days(c.expires)).toBeGreaterThan(29);
    expect(days(c.expires)).toBeLessThanOrEqual(30.01);
  }
  await ctx.close();
});
