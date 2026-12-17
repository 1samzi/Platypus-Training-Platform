import sharp from "sharp";
import { expect, test, devices, type Page } from "@playwright/test";
import { adminSession, createMember, createOrg, PASSWORD, signIn, totp, uniq } from "../integration/helpers";

// Milestone 5 acceptance: an admin uploads a PDF to a sales lesson; the assigned rep opens it; a
// technician cannot open the file (or the rep's lesson or certificate) even by direct URL. The rep
// adds a photo to a sign-off, is approved, and gets a printable certificate.

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const base = {
  objective: "", minutes: 5, body: "", video_url: "", require_ack: true, practice_prompt: "",
  require_practice: false, required: true, require_approval: false, rubric: [] as { id: string; text: string }[],
};

async function signInAt(page: Page, entrance: "sales" | "tech" | "admin", email: string) {
  await page.goto(`/login/${entrance}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("M5: private lesson PDF, sign-off photo and certificate", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const org = await createOrg();
  const { client: api } = await adminSession(org);
  const rep = await createMember(org, "sales");
  const tech = await createMember(org, "tech");
  const repApi = await signIn(rep.email);

  // Course 1: a lesson whose material is a PDF. Course 2: a practical sign-off.
  const guide = (await api.rpc("create_course", { p_title: uniq("Door guide") })).data as string;
  const gv = (await api.from("course_versions").select("id").eq("course_id", guide).single()).data!.id;
  const gl = (await api.rpc("add_lesson", { p_version_id: gv, p_title: "Read the door guide" })).data as string;
  let lu = (await api.from("lessons").select("updated_at").eq("id", gl).single()).data!;
  await api.rpc("save_lesson", { p_lesson_id: gl, p_fields: { ...base, title: "Read the door guide" }, p_questions: [], p_expected_updated_at: lu.updated_at });

  const practical = (await api.rpc("create_course", { p_title: uniq("Ride-along") })).data as string;
  const pvId = (await api.from("course_versions").select("id").eq("course_id", practical).single()).data!.id;
  const pl = (await api.rpc("add_lesson", { p_version_id: pvId, p_title: "Ride-along sign-off" })).data as string;
  lu = (await api.from("lessons").select("updated_at").eq("id", pl).single()).data!;
  await api.rpc("save_lesson", {
    p_lesson_id: pl, p_fields: { ...base, title: "Ride-along sign-off", body: "Ride with a senior rep.", require_ack: false, require_approval: true, rubric: [{ id: "r1", text: "Introduced themselves" }] },
    p_questions: [], p_expected_updated_at: lu.updated_at,
  });
  expect((await api.rpc("publish_version", { p_version_id: pvId })).error).toBeNull();

  // ---- Admin (desktop): upload the PDF in the course builder ----
  const adminUser = await createMember(org, "admin");
  const adminCtx = await browser.newContext({ ...devices["Desktop Chrome"] });
  const admin = await adminCtx.newPage();
  await signInAt(admin, "admin", adminUser.email);
  await admin.getByText("Can’t scan? Enter the key instead").click();
  const secret = (await admin.getByTestId("totp-secret").textContent())!.trim();
  await admin.getByLabel("6-digit code").fill(totp(secret));
  await admin.getByRole("button", { name: "Verify" }).click();
  await expect(admin).toHaveURL(/\/admin$/);

  await admin.goto(`/admin/courses/${guide}?lesson=${gl}`);
  await admin.getByLabel("Caption (optional)").fill("Printable door guide");
  await admin.locator('input[type="file"]').setInputFiles({ name: "Door guide.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(admin.getByText("Uploaded.")).toBeVisible({ timeout: 20_000 });
  await expect(admin.getByTestId("file-Door guide.pdf")).toBeVisible();
  // A disguised program is refused after upload, by its contents.
  await admin.locator('input[type="file"]').setInputFiles({ name: "invoice.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ\x90\x00 not a pdf") });
  await expect(admin.getByText("The file’s contents do not match its type", { exact: false })).toBeVisible({ timeout: 20_000 });
  expect((await api.rpc("publish_version", { p_version_id: gv })).error).toBeNull();

  const pathId = (await api.rpc("create_path", { p_title: uniq("Sales onboarding") })).data as string;
  const pathV = (await api.from("path_versions").select("id").eq("path_id", pathId).single()).data!.id;
  await api.rpc("add_path_item", { p_version_id: pathV, p_course_id: guide });
  await api.rpc("add_path_item", { p_version_id: pathV, p_course_id: practical });
  await api.from("path_versions").update({ grants_clearance: true }).eq("id", pathV);
  expect((await api.rpc("publish_path", { p_version_id: pathV })).error).toBeNull();
  expect((await api.rpc("assign_path", { p_path_id: pathId, p_membership_ids: [rep.membershipId], p_role: null, p_cohort_id: null, p_due_at: null })).error).toBeNull();

  const reqOf = async (course: string) =>
    (await repApi.from("requirements").select("id, enrollments!inner(course_id)").eq("enrollments.course_id", course).single()).data!.id;
  const guideReq = await reqOf(guide);
  const practicalReq = await reqOf(practical);

  // ---- Rep: opens the PDF ----
  await signInAt(page, "sales", rep.email);
  await expect(page).toHaveURL(/:\d+\/sales$/);
  await page.goto(`/lesson/${guideReq}`);
  const link = page.getByRole("link", { name: "Open Door guide.pdf" }).first();
  await expect(link).toBeVisible();
  const fileHref = (await link.getAttribute("href"))!;
  expect(fileHref).toMatch(/^\/files\/[0-9a-f-]{36}$/);
  const pdf = await page.request.get(fileHref);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await page.getByRole("button", { name: "I’ve read this lesson" }).click();
  await expect(page.getByText("Lesson complete.")).toBeVisible();

  // ---- Technician: nothing by direct URL ----
  const techCtx = await browser.newContext({ ...devices["Desktop Chrome"] });
  const techPage = await techCtx.newPage();
  await signInAt(techPage, "tech", tech.email);
  await expect(techPage).toHaveURL(/:\d+\/tech$/);
  expect((await techPage.request.get(fileHref, { maxRedirects: 0 })).status()).toBe(404);
  expect((await techPage.goto(`/lesson/${guideReq}`))?.status()).toBe(404);

  // ---- Rep: sign-off with a photo ----
  await page.goto(`/lesson/${practicalReq}`);
  await page.getByRole("tab", { name: "Practice" }).click();
  const photo = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#1e4d3a" } }).jpeg().toBuffer();
  await page.locator('input[type="file"]').setInputFiles({ name: "ride-along.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("Uploaded.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("file-ride-along.jpg")).toBeVisible();
  await page.getByLabel("Describe what you did").fill("Rode along with a senior rep on 12 doors.");
  await page.getByRole("button", { name: "Submit for sign-off" }).click();
  await expect(page.getByText("waiting for review").first()).toBeVisible();

  // ---- Admin: sees the photo and approves ----
  await admin.goto("/admin/reviews");
  const card = admin.getByRole("article", { name: /Ride-along sign-off/ });
  await expect(card.getByRole("img", { name: "ride-along.jpg" })).toBeVisible();
  await card.getByLabel("Introduced themselves").check();
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(card.getByRole("status")).toHaveText("Approved.");

  // ---- Rep: certified, with a certificate ----
  await page.goto("/sales");
  await expect(page.getByTestId("certified")).toContainText("You’re certified");
  await page.getByRole("link", { name: "View certificate" }).click();
  await expect(page).toHaveURL(/\/certificate\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("certificate-name")).toHaveText("Test sales");
  await expect(page.getByTestId("certificate")).toContainText("PWW-0001");
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  const certPath = new URL(page.url()).pathname;

  expect((await techPage.goto(certPath))?.status()).toBe(404);
  await adminCtx.close();
  await techCtx.close();
});

test("M5: a rep finishes a lesson with the keyboard alone at 360px", async ({ browser }) => {
  test.setTimeout(120_000);
  const org = await createOrg();
  const { client: api } = await adminSession(org);
  const rep = await createMember(org, "sales");
  const course = (await api.rpc("create_course", { p_title: uniq("Keyboard") })).data as string;
  const v = (await api.from("course_versions").select("id").eq("course_id", course).single()).data!.id;
  const l = (await api.rpc("add_lesson", { p_version_id: v, p_title: "Keyboard lesson" })).data as string;
  const { data: lu } = await api.from("lessons").select("updated_at").eq("id", l).single();
  await api.rpc("save_lesson", { p_lesson_id: l, p_fields: { ...base, title: "Keyboard lesson", body: "Short reading." }, p_questions: [], p_expected_updated_at: lu!.updated_at });
  expect((await api.rpc("publish_version", { p_version_id: v })).error).toBeNull();
  await api.rpc("assign_course", { p_course_id: course, p_membership_ids: [rep.membershipId], p_due_at: null });

  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();

  /** Presses Tab until the focused element has this accessible name, then returns. */
  async function tabTo(name: RegExp) {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const label = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el ? (el.getAttribute("aria-label") || el.innerText || (el as HTMLInputElement).labels?.[0]?.innerText || "").trim() : "";
      });
      if (name.test(label)) return;
    }
    throw new Error(`Could not reach ${name} with Tab`);
  }

  await page.goto("/login/sales");
  await tabTo(/^Email/);
  await page.keyboard.type(rep.email);
  await tabTo(/^Password/);
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/:\d+\/sales$/);

  await tabTo(/Start onboarding/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Keyboard lesson", level: 1 })).toBeVisible();
  await tabTo(/I’ve read this lesson/);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Lesson complete.")).toBeVisible();

  // Nothing overflows sideways at 360px.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await ctx.close();
});

test("M5: lesson video resumes where the rep stopped, and explains a blocked embed", async ({ browser }) => {
  test.setTimeout(120_000);
  const org = await createOrg();
  const { client: api } = await adminSession(org);
  const rep = await createMember(org, "sales");
  const repApi = await signIn(rep.email);
  const course = (await api.rpc("create_course", { p_title: uniq("Video") })).data as string;
  const v = (await api.from("course_versions").select("id").eq("course_id", course).single()).data!.id;
  const make = async (title: string, video: string) => {
    const id = (await api.rpc("add_lesson", { p_version_id: v, p_title: title })).data as string;
    const { data: lu } = await api.from("lessons").select("updated_at").eq("id", id).single();
    await api.rpc("save_lesson", { p_lesson_id: id, p_fields: { ...base, title, video_url: video }, p_questions: [], p_expected_updated_at: lu!.updated_at });
  };
  await make("Watch the demo", "https://youtu.be/AAAAAAAAAAA");
  await make("Blocked video", "https://youtu.be/BBBBBBBBBBB");
  expect((await api.rpc("publish_version", { p_version_id: v })).error).toBeNull();
  await api.rpc("assign_course", { p_course_id: course, p_membership_ids: [rep.membershipId], p_due_at: null });
  const { data: reqs } = await repApi.from("requirements").select("id, position").order("position");

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  // Stand-in for YouTube's player: reports a position (or an error) the way the real one does.
  await page.route("https://www.youtube-nocookie.com/embed/**", (route) => {
    const blocked = route.request().url().includes("BBBBBBBBBBB");
    const msg = blocked
      ? `{"event":"onError","info":150}`
      : `{"event":"infoDelivery","info":{"currentTime":95.4,"playerState":2}}`;
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><script>window.addEventListener("message", () => parent.postMessage('${msg}', "*"), { once: true });</script>`,
    });
  });
  await signInAt(page, "sales", rep.email);
  await expect(page).toHaveURL(/:\d+\/sales$/);

  await page.goto(`/lesson/${reqs![0]!.id}`);
  await expect(page.locator('iframe[title="Video: Watch the demo"]')).toBeAttached();
  await expect.poll(async () => (await repApi.from("requirements").select("position_seconds").eq("id", reqs![0]!.id).single()).data!.position_seconds, { timeout: 10_000 }).toBe(95);
  await page.reload();
  await expect(page.getByText("Resuming at 1:35.")).toBeVisible();
  expect(await page.locator('iframe[title="Video: Watch the demo"]').getAttribute("src")).toContain("start=95");

  await page.goto(`/lesson/${reqs![1]!.id}`);
  await expect(page.getByRole("alert").filter({ hasText: "Video unavailable" })).toContainText("Allow embedding");
  await ctx.close();
});
