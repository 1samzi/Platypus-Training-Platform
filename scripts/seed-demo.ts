/**
 * Demo data for looking around the app locally. Safe to re-run: it only adds what is missing.
 *
 *   pnpm seed:demo                       # into the only real organization
 *   pnpm seed:demo --org "Platypus Window Wash"
 *
 * Refuses to run against anything but a local Supabase, unless --trial is given for a separate
 * online trial project (docs/TRIAL.md). A trial needs its own DEMO_PASSWORD in the environment:
 * the local one below is in the repository. Never use --trial on the real site's project.
 * All content is fictional. Demo people sign in at /login/sales or /login/tech.
 */
import { config } from "dotenv";
import { parseArgs } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const LOCAL_PASSWORD = "Demo-viewing-2027";
let demoPassword = LOCAL_PASSWORD;
const DOMAIN = "demo.platypus.local";

type Person = { key: string; name: string; role: "sales" | "tech"; cohort: string; progress: "none" | "started" | "failed-quiz" | "done" };
const PEOPLE: Person[] = [
  { key: "avery", name: "Avery Chen", role: "sales", cohort: "Spring 2027 Sales", progress: "done" },
  { key: "jordan", name: "Jordan Patel", role: "sales", cohort: "Spring 2027 Sales", progress: "failed-quiz" },
  { key: "sam", name: "Sam Okafor", role: "sales", cohort: "Spring 2027 Sales", progress: "none" },
  { key: "riley", name: "Riley Martin", role: "tech", cohort: "Spring 2027 Techs", progress: "started" },
  { key: "casey", name: "Casey Nguyen", role: "tech", cohort: "Spring 2027 Techs", progress: "done" },
];

type LessonSpec = {
  title: string; minutes: number; objective: string; body: string; practice: string;
  quiz: { prompt: string; options: string[]; correct: number }[];
  rubric?: string[];
};
const COURSE = "Demo: Doorstep basics";
const LESSONS: LessonSpec[] = [
  {
    title: "First ten seconds",
    minutes: 6,
    objective: "Open a door conversation calmly and clearly.",
    body: "## Before you knock\n\nStep back from the door and keep your hands visible.\n\n- Smile before the door opens\n- Say your name and the company\n- Ask one short question",
    practice: "Practise your opening line three times with a teammate.",
    quiz: [
      { prompt: "Where should you stand after knocking?", options: ["Right at the door", "A step back"], correct: 1 },
      { prompt: "What do you say first?", options: ["Your name and company", "The price"], correct: 0 },
      { prompt: "How many questions in the opener?", options: ["One short one", "As many as possible"], correct: 0 },
      { prompt: "Where are your hands?", options: ["In your pockets", "Visible"], correct: 1 },
      { prompt: "What comes before the door opens?", options: ["A smile", "Checking your phone"], correct: 0 },
    ],
  },
  { title: "Listening for the real question", minutes: 8, objective: "Hear what the homeowner is really asking.", body: "Most first objections are about time, not price.\n\nRepeat back what you heard before you answer.", practice: "", quiz: [] },
  { title: "Leaving well", minutes: 5, objective: "End every conversation on good terms.", body: "Thank them, leave a card, and close the gate behind you.", practice: "", quiz: [] },
];

function choosePassword(url: string, trial: boolean) {
  const host = new URL(url).hostname;
  if (["localhost", "127.0.0.1", "[::1]"].includes(host)) return;
  if (!trial) {
    console.error(`Refusing to seed demo data into ${host}. Demo data is for the local database or a separate trial (--trial).`);
    process.exit(1);
  }
  const own = process.env.DEMO_PASSWORD ?? "";
  if (own.length < 14 || own === LOCAL_PASSWORD) {
    console.error("An online trial needs its own DEMO_PASSWORD of at least 14 characters. Nothing was changed.");
    process.exit(1);
  }
  demoPassword = own;
}

async function must<T>(p: PromiseLike<{ data: T; error: unknown }>, what: string): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${(error as { message?: string } | null)?.message ?? "no data"}`);
  return data as NonNullable<T>;
}

async function findOrg(db: SupabaseClient, name?: string) {
  const { data } = await db.from("organizations").select("id, name");
  const real = (data ?? []).filter((o) => (name ? o.name === name : !/^org[-_]/.test(o.name)));
  if (real.length !== 1) {
    console.error(name ? `No organization named "${name}".` : `Found ${real.length} organizations; pass --org "Name".`);
    process.exit(1);
  }
  return real[0]!;
}

async function ensureCohort(db: SupabaseClient, orgId: string, label: string) {
  const { data } = await db.from("cohorts").select("id").eq("org_id", orgId).eq("label", label).maybeSingle();
  if (data) return data.id as string;
  const row = await must(db.from("cohorts").insert({ org_id: orgId, label }).select("id").single(), "cohort");
  return row.id as string;
}

async function ensurePerson(db: SupabaseClient, orgId: string, p: Person, cohortId: string) {
  const email = `${p.key}@${DOMAIN}`;
  const { data: existing } = await db.from("memberships").select("id").eq("email", email).maybeSingle();
  if (existing) return existing.id as string;
  const { data, error } = await db.auth.admin.createUser({ email, password: demoPassword, email_confirm: true });
  if (error || !data.user) throw new Error(`create ${email}: ${error?.message}`);
  const m = await must(
    db.from("memberships").insert({ org_id: orgId, user_id: data.user.id, email, display_name: p.name, role: p.role, active: true, joined_at: new Date().toISOString() }).select("id").single(),
    "membership",
  );
  await must(db.from("cohort_members").insert({ org_id: orgId, cohort_id: cohortId, membership_id: m.id }), "cohort member");
  return m.id as string;
}

const SALES_PRACTICAL = "Demo: Ride-along sign-off";
const TECH_PRACTICAL = "Demo: Ladder safety walk-through";
const PRACTICALS: Record<string, LessonSpec[]> = {
  [SALES_PRACTICAL]: [{
    title: "Ride-along with a senior rep", minutes: 30, objective: "Show the doorstep basics on real doors.",
    body: "Spend one shift with a senior rep. Lead at least three conversations.", practice: "Write what happened at each door and what you would change.",
    quiz: [], rubric: ["Introduces self and company", "Leaves space and pauses", "Respects a no immediately"],
  }],
  [TECH_PRACTICAL]: [{
    title: "Supervised ladder set-up", minutes: 20, objective: "Set up and climb safely under supervision.",
    body: "Demonstrate the company ladder procedure with your lead watching.", practice: "Describe the site, the set-up and the checks you made.",
    quiz: [], rubric: ["Checks ground and angle", "Three points of contact", "Tidies the site"],
  }],
};

async function ensureCourse(db: SupabaseClient, orgId: string, title = COURSE, lessons: LessonSpec[] = LESSONS) {
  const { data: existing } = await db.from("courses").select("id, course_versions(id, status)").eq("org_id", orgId).eq("title", title).maybeSingle();
  if (existing) {
    const v = (existing.course_versions as { id: string; status: string }[]).find((x) => x.status === "published");
    if (v) return { courseId: existing.id as string, versionId: v.id };
  }
  const course = existing ?? (await must(db.from("courses").insert({ org_id: orgId, title }).select("id").single(), "course"));
  const version = await must(
    db.from("course_versions").insert({ org_id: orgId, course_id: course.id, number: 1, title, description: "Fictional demo course for looking around." }).select("id").single(),
    "version",
  );
  for (const [i, l] of lessons.entries()) {
    const lesson = await must(
      db.from("lessons").insert({
        org_id: orgId, course_version_id: version.id, position: i, title: l.title, objective: l.objective, minutes: l.minutes,
        body: l.body, practice_prompt: l.practice, require_ack: true, require_practice: false, required: true,
        require_approval: !!l.rubric, rubric: (l.rubric ?? []).map((text, k) => ({ id: `r${k + 1}`, text })),
      }).select("id").single(),
      "lesson",
    );
    for (const [qi, q] of l.quiz.entries()) {
      const options = q.options.map((text, oi) => ({ id: `o${oi}`, text }));
      const question = await must(
        db.from("questions").insert({ org_id: orgId, lesson_id: lesson.id, position: qi, prompt: q.prompt, options, points: 1 }).select("id").single(),
        "question",
      );
      await must(db.from("question_keys").insert({ question_id: question.id, org_id: orgId, correct_option_id: `o${q.correct}`, explanation: "Demo explanation." }), "key");
    }
  }
  await must(db.from("course_versions").update({ status: "published", published_at: new Date().toISOString() }).eq("id", version.id), "publish");
  return { courseId: course.id as string, versionId: version.id as string };
}

async function ensureEnrollment(db: SupabaseClient, orgId: string, membershipId: string, course: { courseId: string; versionId: string }, p: Person) {
  const { data: existing } = await db.from("enrollments").select("id, completed_at").eq("membership_id", membershipId).eq("course_id", course.courseId).maybeSingle();
  if (existing) {
    // Earlier seeds may have left this person behind their current demo state.
    if (p.progress === "done" && !existing.completed_at) {
      const now = new Date().toISOString();
      await must(db.from("requirements").update({ acknowledged_at: now, last_opened_at: now, quiz_passed_at: now, completed_at: now }).eq("enrollment_id", existing.id).select("id"), "complete");
      await must(db.from("enrollments").update({ completed_at: now }).eq("id", existing.id).select("id"), "enrollment complete");
    }
    return;
  }
  const due = new Date(Date.now() + (p.key === "sam" ? -2 : 14) * 86400_000).toISOString(); // Sam is overdue
  const e = await must(
    db.from("enrollments").insert({ org_id: orgId, membership_id: membershipId, course_id: course.courseId, course_version_id: course.versionId, due_at: due }).select("id").single(),
    "enrollment",
  );
  const lessons = await must(db.from("lessons").select("id, position").eq("course_version_id", course.versionId).order("position"), "lessons");
  const reqs = await must(
    db.from("requirements").insert(lessons.map((l, i) => ({ org_id: orgId, enrollment_id: e.id, lesson_id: l.id, position: i, required: true }))).select("id, lesson_id, position"),
    "requirements",
  );
  const first = reqs.find((r) => r.position === 0)!;
  const now = new Date().toISOString();
  const questions = await must(db.from("questions").select("id, position").eq("lesson_id", first.lesson_id).order("position"), "questions");
  const keys = await must(db.from("question_keys").select("question_id, correct_option_id").in("question_id", questions.map((q) => q.id)), "keys");
  const answers = (right: number) =>
    Object.fromEntries(questions.map((q, i) => [q.id, i < right ? keys.find((k) => k.question_id === q.id)!.correct_option_id : "zz"]));
  const attempt = (right: number, ago: number) => ({
    org_id: orgId, requirement_id: first.id, membership_id: membershipId, request_key: crypto.randomUUID(), answers: answers(right),
    score_points: right, max_points: questions.length, passed: right * 100 >= 80 * questions.length,
    submitted_at: new Date(Date.now() - ago * 3600_000).toISOString(),
  });

  if (p.progress === "started") {
    await must(db.from("requirements").update({ last_opened_at: now, acknowledged_at: now }).eq("id", first.id), "progress");
  }
  if (p.progress === "failed-quiz") {
    await must(db.from("requirements").update({ last_opened_at: now, acknowledged_at: now }).eq("id", first.id), "progress");
    await must(db.from("attempts").insert(attempt(3, 5)), "attempt");
  }
  if (p.progress === "done") {
    await must(db.from("attempts").insert([attempt(3, 30), attempt(5, 28)]), "attempts");
    for (const r of reqs) {
      await must(
        db.from("requirements").update({ last_opened_at: now, acknowledged_at: now, completed_at: now, quiz_passed_at: r.position === 0 ? now : null }).eq("id", r.id),
        "complete",
      );
    }
    await must(db.from("enrollments").update({ completed_at: now }).eq("id", e.id), "enrollment complete");
  }
}

type Course = { courseId: string; versionId: string };

/** A published two-course demo path: the doorstep course, then a practical that needs sign-off. */
async function ensurePath(db: SupabaseClient, orgId: string, title: string, courses: Course[]) {
  const { data: existing } = await db.from("paths").select("id, path_versions(id, status)").eq("org_id", orgId).eq("title", title).maybeSingle();
  if (existing) {
    const v = (existing.path_versions as { id: string; status: string }[]).find((x) => x.status === "published");
    if (v) return { pathId: existing.id as string, versionId: v.id };
  }
  const path = existing ?? (await must(db.from("paths").insert({ org_id: orgId, title }).select("id").single(), "path"));
  const version = await must(
    db.from("path_versions").insert({ org_id: orgId, path_id: path.id, number: 1, title, description: "Fictional demo path.", grants_clearance: true }).select("id").single(),
    "path version",
  );
  let prev: string | null = null;
  for (const [i, c] of courses.entries()) {
    const it = await must(
      db.from("path_items").insert({ org_id: orgId, path_version_id: version.id, course_id: c.courseId, course_version_id: c.versionId, position: i, required: true }).select("id").single(),
      "path item",
    );
    if (prev) await must(db.from("path_item_prereqs").insert({ org_id: orgId, item_id: it.id, requires_item_id: prev }).select("item_id"), "prereq");
    prev = it.id;
  }
  await must(db.from("path_versions").update({ status: "published", published_at: new Date().toISOString() }).eq("id", version.id).select("id"), "publish path");
  return { pathId: path.id as string, versionId: version.id as string };
}

type PracticalState = "none" | "pending" | "approved";

async function ensurePathEnrollment(db: SupabaseClient, orgId: string, membershipId: string, path: { pathId: string; versionId: string }, practical: Course, practicalState: PracticalState) {
  const { data: existing } = await db.from("path_enrollments").select("id").eq("membership_id", membershipId).eq("path_id", path.pathId).maybeSingle();
  if (existing) return;
  const due = new Date(Date.now() + 21 * 86400_000).toISOString();
  const pe = await must(
    db.from("path_enrollments").insert({ org_id: orgId, membership_id: membershipId, path_id: path.pathId, path_version_id: path.versionId, due_at: due }).select("id").single(),
    "path enrollment",
  );
  const items = await must(db.from("path_items").select("id, course_id, course_version_id").eq("path_version_id", path.versionId).order("position"), "items");
  const now = new Date().toISOString();
  for (const it of items) {
    let { data: e } = await db.from("enrollments").select("id").eq("membership_id", membershipId).eq("course_id", it.course_id).maybeSingle();
    if (!e) {
      e = await must(
        db.from("enrollments").insert({ org_id: orgId, membership_id: membershipId, course_id: it.course_id, course_version_id: it.course_version_id, due_at: due }).select("id").single(),
        "enrollment",
      );
      const lessons = await must(db.from("lessons").select("id, position").eq("course_version_id", it.course_version_id!).order("position"), "lessons");
      const reqs = await must(
        db.from("requirements").insert(lessons.map((l, i) => ({ org_id: orgId, enrollment_id: e!.id, lesson_id: l.id, position: i, required: true }))).select("id"),
        "requirements",
      );
      if (it.course_id === practical.courseId && practicalState !== "none") {
        const r = reqs[0]!;
        await must(db.from("requirements").update({ acknowledged_at: now, last_opened_at: now }).eq("id", r.id).select("id"), "ack");
        const ev = await must(
          db.from("evidence").insert({
            org_id: orgId, requirement_id: r.id, membership_id: membershipId, revision: 1, request_key: crypto.randomUUID(),
            body: "Led four doors with my lead. Paused after each no and thanked them. Next time I will slow my opening line.",
            status: practicalState === "approved" ? "approved" : "pending",
          }).select("id").single(),
          "evidence",
        );
        if (practicalState === "approved") {
          await must(db.from("reviews").insert({ org_id: orgId, evidence_id: ev.id, checks: { r1: true, r2: true, r3: true }, decision: "approved", comments: "Calm and clear. Well done." }).select("id"), "review");
          await must(db.from("requirements").update({ approved_at: now, completed_at: now }).eq("id", r.id).select("id"), "approve");
          await must(db.from("enrollments").update({ completed_at: now }).eq("id", e.id).select("id"), "complete");
        }
      }
    }
    await must(db.from("path_enrollment_items").insert({ org_id: orgId, path_enrollment_id: pe.id, path_item_id: it.id, enrollment_id: e!.id }).select("path_item_id"), "link");
  }
  // Fully complete → mark complete and clear once.
  const { data: open } = await db
    .from("path_enrollment_items")
    .select("enrollments!inner(completed_at)")
    .eq("path_enrollment_id", pe.id)
    .is("enrollments.completed_at", null);
  if (!open?.length) {
    await must(db.from("path_enrollments").update({ completed_at: now }).eq("id", pe.id).select("id"), "path complete");
    await must(db.from("clearances").insert({ org_id: orgId, path_enrollment_id: pe.id, membership_id: membershipId }).select("id"), "clearance");
  }
}

// ---------------------------------------------------------------------------
// Milestone 4: library items, a short daily rotation and one saved item.
// Fictional demo text; no invented media URLs (spec).
// ---------------------------------------------------------------------------

type DemoResource = {
  code: string; shelf: string; format: "book" | "video" | "link" | "script" | "guide"; title: string; author?: string;
  audience: "everyone" | "sales" | "tech"; rights: "pending" | "owned" | "licensed" | "link_only";
  status?: "draft" | "published"; minutes?: number; takeaway?: string; exercise?: string; purpose?: string; next_action?: string;
};
const RESOURCES: DemoResource[] = [
  { code: "DEMO-ATOMIC", shelf: "Self-development", format: "book", title: "Atomic Habits", author: "James Clear", audience: "everyone", rights: "link_only",
    takeaway: "Small actions repeated every day beat occasional big efforts. Attach practice to something you already do.",
    exercise: "Choose a cue for daily pitch practice." },
  { code: "DEMO-SPIN", shelf: "Sales books", format: "book", title: "SPIN Selling", author: "Neil Rackham", audience: "sales", rights: "link_only",
    takeaway: "Good questions about the homeowner's situation and priorities do more than a longer pitch.",
    exercise: "Write two discovery questions about the homeowner's priorities." },
  { code: "DEMO-OPENER", shelf: "Scripts", format: "script", title: "Demo: Doorstep opener", audience: "sales", rights: "owned", minutes: 3,
    takeaway: "Step back after knocking. \"Hi, I'm Jordan with Platypus Window Wash. Do you have a minute for a quick question?\" Then pause.",
    exercise: "Say the opener once rushed and once with a pause. Which gave the listener room to answer?",
    next_action: "Use the pause on your first door today." },
  { code: "DEMO-NO", shelf: "Motivation", format: "link", title: "Demo: Recovering after a no", audience: "everyone", rights: "owned", minutes: 4,
    takeaway: "A no ends one conversation, not your day. Thank them, clear the path and give the next door a fresh start.",
    next_action: "Thank the next person who declines." },
  { code: "DEMO-LADDER", shelf: "Field guides", format: "guide", title: "Demo: Ladder setup checklist", audience: "tech", rights: "owned", minutes: 5,
    takeaway: "Fictional demo checklist. Real procedures come from the company once approved.",
    exercise: "Walk a crew lead through your setup out loud." },
  { code: "DEMO-VIDEO-SLOT", shelf: "Demonstrations", format: "video", title: "Demo: Founder welcome (slot)", audience: "everyone", rights: "pending", status: "draft",
    purpose: "Placeholder until the real welcome video is recorded." },
];
const DAILY = [
  { code: "DEMO-DAILY-1", theme: "Courage", quote: "Give the next door a fresh start.", verse_reference: "Psalm 56:3", action: "Pause after your first question today." },
  { code: "DEMO-DAILY-2", theme: "Listening", quote: "Let the homeowner finish the thought.", verse_reference: "James 1:19", action: "Pause before responding." },
  { code: "DEMO-DAILY-3", theme: "Rejection", quote: "A respectful exit is part of a good pitch.", verse_reference: "Joshua 1:9", action: "Practise thanking someone who declines." },
];

async function ensureLibraryAndDaily(db: SupabaseClient, orgId: string, saverMembershipId: string) {
  const shelves = await must(db.from("library_shelves").select("id, name").eq("org_id", orgId), "shelves");
  const shelfId = (name: string) => shelves.find((s) => s.name === name)?.id;
  let saved: string | null = null;
  for (const r of RESOURCES) {
    const { data: existing } = await db.from("resources").select("id").eq("org_id", orgId).eq("seed_code", r.code).maybeSingle();
    let id = existing?.id as string | undefined;
    if (!id) {
      const shelf = shelfId(r.shelf);
      if (!shelf) continue; // shelf renamed or removed by an admin
      const row = await must(
        db.from("resources").insert({
          org_id: orgId, shelf_id: shelf, format: r.format, title: r.title, author: r.author ?? "", audience: r.audience,
          rights: r.rights, status: r.status ?? "published", minutes: r.minutes ?? null, takeaway: r.takeaway ?? "",
          exercise: r.exercise ?? "", purpose: r.purpose ?? "", next_action: r.next_action ?? "",
          source: "Fictional demo content", seed_code: r.code,
        }).select("id").single(),
        "resource",
      );
      id = row.id as string;
    }
    if (r.code === "DEMO-ATOMIC") saved = id;
  }
  if (saved) {
    await db.from("bookmarks").upsert({ org_id: orgId, membership_id: saverMembershipId, resource_id: saved }, { ignoreDuplicates: true });
  }
  for (const [i, d] of DAILY.entries()) {
    const { data: existing } = await db.from("daily_entries").select("id").eq("org_id", orgId).eq("seed_code", d.code).maybeSingle();
    if (existing) continue;
    await must(
      db.from("daily_entries").insert({
        org_id: orgId, position: 100 + i, theme: d.theme, quote: d.quote, action: d.action,
        verse_reference: d.verse_reference, status: "published", seed_code: d.code,
      }).select("id").single(),
      "daily",
    );
  }
}

async function main() {
  const { values } = parseArgs({ options: { org: { type: "string" }, trial: { type: "boolean", default: false } } });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local (run pnpm db:env).");
    process.exit(1);
  }
  choosePassword(url, values.trial);
  const db = createClient(url, key, { auth: { persistSession: false } });
  const org = await findOrg(db, values.org);

  const cohorts = new Map<string, string>();
  for (const label of new Set(PEOPLE.map((p) => p.cohort))) cohorts.set(label, await ensureCohort(db, org.id, label));
  const course = await ensureCourse(db, org.id);
  const salesPractical = await ensureCourse(db, org.id, SALES_PRACTICAL, PRACTICALS[SALES_PRACTICAL]);
  const techPractical = await ensureCourse(db, org.id, TECH_PRACTICAL, PRACTICALS[TECH_PRACTICAL]);
  const salesPath = await ensurePath(db, org.id, "Demo: Sales onboarding", [course, salesPractical]);
  const techPath = await ensurePath(db, org.id, "Demo: Technician onboarding", [course, techPractical]);
  // Avery's sign-off waits for review; Casey is fully cleared.
  const practicalState: Record<string, PracticalState> = { avery: "pending", casey: "approved" };
  const members = new Map<string, string>();
  for (const p of PEOPLE) {
    const membershipId = await ensurePerson(db, org.id, p, cohorts.get(p.cohort)!);
    members.set(p.key, membershipId);
    await ensureEnrollment(db, org.id, membershipId, course, p);
    await ensurePathEnrollment(db, org.id, membershipId, p.role === "sales" ? salesPath : techPath, p.role === "sales" ? salesPractical : techPractical, practicalState[p.key] ?? "none");
  }

  await ensureLibraryAndDaily(db, org.id, members.get("avery")!);

  console.log(`\nDemo data ready in "${org.name}".`);
  console.log(`Sign in at ${process.env.APP_URL ?? "http://localhost:3000"}/login with any of these (password: ${demoPassword === LOCAL_PASSWORD ? "LOCAL_PASSWORD in scripts/seed-demo.ts" : "DEMO_PASSWORD in your trial settings"}):\n`);
  for (const p of PEOPLE) console.log(`  ${p.role.padEnd(5)}  ${p.key}@${DOMAIN}  ${p.name}  (${p.progress})`);
  console.log("");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
