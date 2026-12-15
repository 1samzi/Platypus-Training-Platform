import { test } from "@playwright/test";
import { createMember, createOrg, PASSWORD, signIn, enrollAndVerifyMfa, totp, service } from "../integration/helpers";

// Visual capture only (run with SCREENS_DIR set). Not part of the normal suite.
test.skip(!process.env.SCREENS_DIR, "set SCREENS_DIR to capture screenshots");

test("capture key screens", async ({ page }, info) => {
  const dir = process.env.SCREENS_DIR!;
  const tag = info.project.name;
  const org = await createOrg();
  await service().from("cohorts").insert({ org_id: org, label: "Spring 2027" });
  const rep = await createMember(org, "sales");
  await createMember(org, "tech");
  const admin = await createMember(org, "admin");
  const adminApi = await signIn(admin.email);
  const secret = await enrollAndVerifyMfa(adminApi);

  await page.goto("/login");
  await page.screenshot({ path: `${dir}/${tag}-login.png`, fullPage: true });
  await page.goto("/login/sales");
  await page.screenshot({ path: `${dir}/${tag}-login-sales.png`, fullPage: true });

  await page.getByLabel("Email").fill(rep.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => u.pathname === "/sales");
  await page.screenshot({ path: `${dir}/${tag}-sales-home.png`, fullPage: true });
  await page.context().clearCookies();

  await page.goto("/login/admin");
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/mfa/);
  await page.screenshot({ path: `${dir}/${tag}-mfa.png`, fullPage: true });
  await new Promise((r) => setTimeout(r, 31_000 - (Date.now() % 30_000))); // fresh TOTP window
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL(/\/admin$/);
  await page.screenshot({ path: `${dir}/${tag}-admin.png`, fullPage: true });
  await page.goto("/admin/people");
  await page.screenshot({ path: `${dir}/${tag}-people.png`, fullPage: true });
});
