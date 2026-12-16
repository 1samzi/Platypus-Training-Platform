import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminSession, createMember, createOrg, service, signIn, uniq, type TestUser } from "./helpers";

// Milestone 4: library, daily cards, the private verse preference and reminders.
// Fictional fixtures only.

let org: string;
let admin: SupabaseClient;
let rep: TestUser, repC: SupabaseClient;
let rep2: TestUser, rep2C: SupabaseClient;
let tech: TestUser, techC: SupabaseClient;
let shelf: string;

const lessonBase = {
  objective: "", minutes: 5, body: "Fixture reading.", video_url: "", require_ack: true,
  practice_prompt: "", require_practice: false, required: true, require_approval: false, rubric: [] as { id: string; text: string }[],
};

async function publishedCourse(fields: Partial<typeof lessonBase> = {}) {
  const id = (await admin.rpc("create_course", { p_title: uniq("course") })).data as string;
  const { data: v } = await admin.from("course_versions").select("id").eq("course_id", id).single();
  const lesson = (await admin.rpc("add_lesson", { p_version_id: v!.id, p_title: "Fixture lesson" })).data as string;
  const { data: l } = await admin.from("lessons").select("updated_at").eq("id", lesson).single();
  const saved = await admin.rpc("save_lesson", {
    p_lesson_id: lesson, p_fields: { ...lessonBase, title: "Fixture lesson", ...fields }, p_questions: [], p_expected_updated_at: l!.updated_at,
  });
  expect(saved.error).toBeNull();
  expect((await admin.rpc("publish_version", { p_version_id: v!.id })).error).toBeNull();
  return id;
}

async function resource(fields: Record<string, unknown>) {
  const { data, error } = await admin
    .from("resources")
    .insert({ org_id: org, shelf_id: shelf, format: "book", title: uniq("book"), rights: "link_only", status: "published", ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data!.id as string;
}

beforeAll(async () => {
  org = await createOrg();
  admin = (await adminSession(org)).client;
  rep = await createMember(org, "sales");
  rep2 = await createMember(org, "sales");
  tech = await createMember(org, "tech");
  [repC, rep2C, techC] = await Promise.all([signIn(rep.email), signIn(rep2.email), signIn(tech.email)]);
  const { data } = await admin.from("library_shelves").select("id, name").eq("org_id", org).order("position");
  expect(data!.map((s) => s.name)).toEqual(["Sales books", "Self-development", "Demonstrations", "Motivation", "Scripts", "Field guides"]);
  shelf = data![0]!.id;
});

describe("library", () => {
  it("shows learners only published items for their role", async () => {
    const forSales = await resource({ audience: "sales" });
    const forAll = await resource({ audience: "everyone" });
    const draft = await resource({ status: "draft", rights: "pending" });
    const forTech = await resource({ audience: "tech" });
    const seen = async (c: SupabaseClient) => new Set(((await c.from("resources").select("id")).data ?? []).map((r) => r.id));
    const repSees = await seen(repC);
    expect(repSees.has(forSales) && repSees.has(forAll)).toBe(true);
    expect(repSees.has(draft) || repSees.has(forTech)).toBe(false);
    const techSees = await seen(techC);
    expect(techSees.has(forTech) && techSees.has(forAll)).toBe(true);
    expect(techSees.has(forSales)).toBe(false);
  });

  it("refuses to publish before rights are confirmed, and refuses unapproved video hosts", async () => {
    const pending = await admin.from("resources").insert({ org_id: org, shelf_id: shelf, format: "book", title: "x", rights: "pending", status: "published" });
    expect(pending.error).not.toBeNull();
    const badVideo = await admin.from("resources").insert({ org_id: org, shelf_id: shelf, format: "video", title: "x", url: "https://example.com/v.mp4" });
    expect(badVideo.error).not.toBeNull();
    const notHttps = await admin.from("resources").insert({ org_id: org, shelf_id: shelf, format: "link", title: "x", url: "javascript:alert(1)" });
    expect(notHttps.error).not.toBeNull();
  });

  it("learners cannot create, edit or delete library items", async () => {
    const id = await resource({ audience: "sales" });
    expect((await repC.from("resources").insert({ org_id: org, shelf_id: shelf, format: "book", title: "mine", rights: "owned" })).error).not.toBeNull();
    await repC.from("resources").update({ title: "hacked" }).eq("id", id);
    await repC.from("resources").delete().eq("id", id);
    const { data } = await admin.from("resources").select("title").eq("id", id).single();
    expect(data!.title).not.toBe("hacked");
  });

  it("keeps saved items private and only for visible items", async () => {
    const visible = await resource({ audience: "sales" });
    const hidden = await resource({ audience: "tech" });
    expect((await repC.from("bookmarks").insert({ org_id: org, membership_id: rep.membershipId, resource_id: visible })).error).toBeNull();
    expect((await repC.from("bookmarks").insert({ org_id: org, membership_id: rep.membershipId, resource_id: hidden })).error).not.toBeNull();
    // Saving for someone else is refused.
    expect((await repC.from("bookmarks").insert({ org_id: org, membership_id: rep2.membershipId, resource_id: visible })).error).not.toBeNull();
    expect((await rep2C.from("bookmarks").select("resource_id")).data).toEqual([]);
    expect((await admin.from("bookmarks").select("resource_id")).data).toEqual([]);
    expect((await repC.from("bookmarks").select("resource_id")).data).toEqual([{ resource_id: visible }]);
  });

  it("does not delete a shelf that still holds items", async () => {
    await resource({});
    await admin.from("library_shelves").delete().eq("id", shelf);
    expect((await admin.from("library_shelves").select("id").eq("id", shelf)).data).toHaveLength(1);
  });
});

describe("daily cards", () => {
  let rotation: string[];

  beforeAll(async () => {
    const rows = [0, 1, 2].map((i) => ({
      org_id: org, position: i, theme: `T${i}`, quote: `Quote ${i}`, action: `Action ${i}`,
      verse_reference: `Psalm ${i + 1}:1`, verse_text: i === 0 ? "Fixture verse text." : "", translation: i === 0 ? "FIX" : "",
      verse_permission: i === 0 ? "pending" : "none", status: "published",
    }));
    const { data, error } = await admin.from("daily_entries").insert(rows).select("quote, position").order("position");
    if (error) throw error;
    rotation = data!.map((r) => r.quote);
    // A draft never shows.
    await admin.from("daily_entries").insert({ org_id: org, position: 3, quote: "Draft quote", status: "draft" });
  });

  it("is stable on refresh and changes at Calgary midnight", async () => {
    // Alberta is on UTC-6 all year from Nov 2026 (tzdata 2026c): midnight is 06:00Z.
    const before = "2027-01-10T05:59:59Z";
    const after = "2027-01-10T06:00:00Z";
    const a1 = (await repC.rpc("daily_card", { p_at: before })).data;
    const a2 = (await repC.rpc("daily_card", { p_at: before })).data;
    const b = (await repC.rpc("daily_card", { p_at: after })).data;
    expect(a1).toEqual(a2);
    expect(a1.date).toBe("2027-01-09");
    expect(b.date).toBe("2027-01-10");
    expect(a1.quote).not.toBe(b.quote);
    expect(rotation).toContain(a1.quote);
    expect(rotation).toContain(b.quote);
    // Three days cover the whole rotation; drafts never appear.
    const days = await Promise.all(["2027-01-11T12:00:00Z", "2027-01-12T12:00:00Z", "2027-01-13T12:00:00Z"].map((t) => repC.rpc("daily_card", { p_at: t })));
    expect(new Set(days.map((d) => d.data.quote))).toEqual(new Set(rotation));
  });

  it("a dated card overrides the rotation, role-specific first", async () => {
    await admin.from("daily_entries").insert([
      { org_id: org, local_date: "2027-02-01", audience: "everyone", quote: "Everyone override", status: "published" },
      { org_id: org, local_date: "2027-02-01", audience: "tech", quote: "Tech override", status: "published" },
    ]);
    const at = "2027-02-01T18:00:00Z";
    expect((await repC.rpc("daily_card", { p_at: at })).data.quote).toBe("Everyone override");
    expect((await techC.rpc("daily_card", { p_at: at })).data.quote).toBe("Tech override");
    const dup = await admin.from("daily_entries").insert({ org_id: org, local_date: "2027-02-01", quote: "Second", status: "published" });
    expect(dup.error?.code).toBe("23505");
  });

  it("shows verse text only once permission is granted", async () => {
    const day = async () => {
      for (const d of ["2027-03-01", "2027-03-02", "2027-03-03"]) {
        const c = (await repC.rpc("daily_card", { p_at: `${d}T18:00:00Z` })).data;
        if (c.quote === rotation[0]) return c;
      }
      throw new Error("rotation day not found");
    };
    const before = await day();
    expect(before.verse_reference).toBe("Psalm 1:1");
    expect(before.verse_text).toBeNull();
    await admin.from("daily_entries").update({ verse_permission: "granted" }).eq("org_id", org).eq("quote", rotation[0]);
    const after = await day();
    expect(after.verse_text).toBe("Fixture verse text.");
    expect(after.translation).toBe("FIX");
  });

  it("learners cannot read the table directly or edit cards", async () => {
    expect((await repC.from("daily_entries").select("id")).data).toEqual([]);
    expect((await repC.from("daily_entries").insert({ org_id: org, quote: "mine", status: "published" })).error).not.toBeNull();
  });

  it("hiding verses is private and has no effect on training", async () => {
    const courseId = await publishedCourse();
    await admin.rpc("assign_course", { p_course_id: courseId, p_membership_ids: [rep2.membershipId], p_due_at: null });
    const { data: req } = await rep2C.from("requirements").select("id").single();
    await rep2C.rpc("update_progress", { p_requirement_id: req!.id, p_acknowledge: true, p_practice_done: false, p_position_seconds: null });
    const progressBefore = (await rep2C.from("requirements").select("completed_at").eq("id", req!.id).single()).data;

    expect((await rep2C.rpc("set_show_verse", { p_show: false })).error).toBeNull();
    const card = (await rep2C.rpc("daily_card", { p_at: "2027-01-10T18:00:00Z" })).data;
    expect(card.show_verse).toBe(false);
    expect(card.verse_reference).toBeNull();
    expect(card.verse_text).toBeNull();
    expect(card.quote).toBeTruthy();

    const progressAfter = (await rep2C.from("requirements").select("completed_at").eq("id", req!.id).single()).data;
    expect(progressAfter).toEqual(progressBefore);
    expect(progressAfter!.completed_at).not.toBeNull();
    // Admins cannot see the choice; other learners cannot either.
    expect((await admin.from("member_preferences").select("show_verse")).data).toEqual([]);
    expect((await repC.from("member_preferences").select("show_verse")).data).toEqual([]);
    // Turning verses back on restores them.
    await rep2C.rpc("set_show_verse", { p_show: true });
    expect((await rep2C.rpc("daily_card", { p_at: "2027-01-10T18:00:00Z" })).data.verse_reference).not.toBeNull();
  });

  it("returns nothing when no card is published (hidden gracefully)", async () => {
    const empty = await createOrg();
    const lone = await createMember(empty, "sales");
    const c = await signIn(lone.email);
    const res = await c.rpc("daily_card", {});
    expect(res.error).toBeNull();
    expect(res.data).toBeNull();
  });

  it("admins preview a role and date; learners cannot", async () => {
    const p = await admin.rpc("daily_preview", { p_org: org, p_role: "tech", p_date: "2027-02-01" });
    expect(p.data.quote).toBe("Tech override");
    expect((await repC.rpc("daily_preview", { p_org: org, p_role: "tech", p_date: "2027-02-01" })).error).not.toBeNull();
  });
});

describe("reminders", () => {
  let learner: TestUser, learnerC: SupabaseClient;
  const notes = async (c: SupabaseClient) =>
    ((await c.from("notifications").select("kind, title, link, read_at").order("created_at")).data ?? []) as {
      kind: string; title: string; link: string; read_at: string | null;
    }[];

  beforeAll(async () => {
    learner = await createMember(org, "sales");
    learnerC = await signIn(learner.email);
  });

  it("notifies once at assignment, before the due date and after it", async () => {
    const soon = await publishedCourse();
    const late = await publishedCourse();
    const dueSoon = new Date(Date.now() + 12 * 3600_000).toISOString();
    const pastDue = new Date(Date.now() - 3600_000).toISOString();
    await admin.rpc("assign_course", { p_course_id: soon, p_membership_ids: [learner.membershipId], p_due_at: dueSoon });
    await admin.rpc("assign_course", { p_course_id: late, p_membership_ids: [learner.membershipId], p_due_at: pastDue });

    const first = await learnerC.rpc("sync_notifications");
    expect(first.error).toBeNull();
    const again = await learnerC.rpc("sync_notifications");
    expect(again.data).toBe(first.data);
    const kinds = (await notes(learnerC)).map((n) => n.kind).sort();
    expect(kinds).toEqual(["assigned", "assigned", "due_soon", "overdue"]);
    expect(first.data).toBe(4);
  });

  it("notifies on a review decision and on clearance-free approval only to the learner", async () => {
    const practical = await publishedCourse({ require_approval: true, rubric: [{ id: "r1", text: "Asks permission" }] });
    await admin.rpc("assign_course", { p_course_id: practical, p_membership_ids: [learner.membershipId], p_due_at: null });
    const { data: req } = await learnerC
      .from("requirements")
      .select("id, enrollments!inner(course_id)")
      .eq("enrollments.course_id", practical)
      .single();
    await learnerC.rpc("update_progress", { p_requirement_id: req!.id, p_acknowledge: true, p_practice_done: false, p_position_seconds: null });
    const ev = await learnerC.rpc("submit_evidence", { p_requirement_id: req!.id, p_body: "Did the walk-through", p_request_key: randomUUID() });
    expect(ev.error).toBeNull();
    const { data: evidence } = await admin.from("evidence").select("id").eq("requirement_id", req!.id).single();
    expect((await admin.rpc("review_evidence", { p_evidence_id: evidence!.id, p_checks: { r1: false }, p_decision: "changes_requested", p_comments: "Ask first." })).error).toBeNull();

    await learnerC.rpc("sync_notifications");
    const mine = await notes(learnerC);
    const change = mine.find((n) => n.kind === "review_changes");
    expect(change?.link).toBe(`/lesson/${req!.id}`);
    // Nobody else gets it, and the admin gets no learner reminders.
    await repC.rpc("sync_notifications");
    expect((await notes(repC)).some((n) => n.kind === "review_changes")).toBe(false);
    expect(await admin.rpc("sync_notifications").then((r) => r.data)).toBe(0);
    expect((await admin.from("notifications").select("id")).data).toEqual([]);
  });

  it("only the owner can read or mark reminders, and only read_at can change", async () => {
    const mine = (await learnerC.from("notifications").select("id").limit(1).single()).data!;
    // Another learner cannot see or mark it.
    expect((await repC.from("notifications").select("id").eq("id", mine.id)).data).toEqual([]);
    await repC.rpc("mark_notifications_read", { p_ids: [mine.id] });
    expect((await learnerC.from("notifications").select("read_at").eq("id", mine.id).single()).data!.read_at).toBeNull();
    // The owner cannot rewrite the text, only mark it read.
    expect((await learnerC.from("notifications").update({ title: "Forged" }).eq("id", mine.id)).error).not.toBeNull();
    expect((await learnerC.from("notifications").insert({ org_id: org, membership_id: learner.membershipId, kind: "cleared", title: "Forged", dedupe_key: "x" })).error).not.toBeNull();
    await learnerC.rpc("mark_notifications_read", { p_ids: [mine.id] });
    expect((await learnerC.from("notifications").select("read_at").eq("id", mine.id).single()).data!.read_at).not.toBeNull();
    // Mark all.
    await learnerC.rpc("mark_notifications_read", { p_ids: null });
    expect((await notes(learnerC)).every((n) => n.read_at)).toBe(true);
    expect((await learnerC.rpc("sync_notifications")).data).toBe(0);
  });

  it("deactivated learners get nothing", async () => {
    const gone = await createMember(org, "sales");
    const c = await signIn(gone.email);
    await service().from("memberships").update({ active: false }).eq("id", gone.membershipId);
    expect((await c.rpc("sync_notifications")).data).toBe(0);
    expect((await c.rpc("daily_card", {})).data).toBeNull();
    expect((await c.from("resources").select("id")).data).toEqual([]);
  });
});

describe("starter library import", () => {
  const RESOURCES = {
    daily: [{ theme: "Courage", quote: "Fixture quote.", verse_reference: "Psalm 1:1", action: "Fixture action." }],
    books: [{ category: "Sales", title: "Fixture Book", author: "A. Author", exercise: "Fixture exercise." }],
    video_candidates: [{ module: "S03", topic: "Fixture topic", review_url: "https://www.youtube.com/watch?v=abcdefghijk" }],
  };

  it("imports drafts once, service role only, and validates first", async () => {
    const o = await createOrg();
    expect((await admin.rpc("import_starter_resources", { p_org: o, p_resources: RESOURCES })).error).not.toBeNull();
    const bad = { ...RESOURCES, books: [...RESOURCES.books, { category: "Cooking", title: "Nope" }] };
    expect((await service().rpc("import_starter_resources", { p_org: o, p_resources: bad })).error).not.toBeNull();
    expect((await service().from("resources").select("id").eq("org_id", o)).data).toEqual([]);

    expect((await service().rpc("import_starter_resources", { p_org: o, p_resources: RESOURCES })).data).toEqual({ created: 3 });
    expect((await service().rpc("import_starter_resources", { p_org: o, p_resources: RESOURCES })).data).toEqual({ created: 0 });
    const { data: items } = await service().from("resources").select("status, rights").eq("org_id", o);
    expect(items!.every((r) => r.status === "draft" && r.rights === "pending")).toBe(true);
    const { data: daily } = await service().from("daily_entries").select("status, verse_text").eq("org_id", o);
    expect(daily).toEqual([{ status: "draft", verse_text: "" }]);
  });
});
