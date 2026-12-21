import { STATUSES, type ReportRow, type Status } from "@/lib/report";

/** Pure calculations behind the admin dashboard panels (D-049). */

const DAY = 86_400_000;
/** No training activity for this many days counts as "gone quiet". */
export const QUIET_DAYS = 7;

export type QuizAttempt = {
  membership_id: string;
  requirement_id: string;
  passed: boolean;
  submitted_at: string;
  lesson_id: string;
  lesson: string;
  course: string;
};

export type Reason = { kind: "overdue" | "quiz" | "quiet" | "unassigned"; text: string };
export type AttentionItem = { membershipId: string; name: string; role: ReportRow["role"]; cohort: string | null; reasons: Reason[] };

const SEVERITY: Reason["kind"][] = ["overdue", "quiz", "quiet", "unassigned"];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const daysSince = (iso: string, now: number) => Math.max(0, Math.floor((now - Date.parse(iso)) / DAY));

/** Everyone who needs a nudge or a fix, most serious first. One entry per person. */
export function needsAttention(rows: ReportRow[], attempts: QuizAttempt[], now = Date.now()): AttentionItem[] {
  // Quizzes tried but not passed yet, per person.
  const quizzes = new Map<string, { member: string; lesson: string; tries: number; passed: boolean }>();
  for (const a of attempts) {
    const q = quizzes.get(a.requirement_id) ?? { member: a.membership_id, lesson: a.lesson, tries: 0, passed: false };
    q.tries += 1;
    q.passed ||= a.passed;
    quizzes.set(a.requirement_id, q);
  }
  const items: AttentionItem[] = [];
  for (const r of rows) {
    const reasons: Reason[] = [];
    if (r.overdue && r.nextDue) {
      const late = daysSince(r.nextDue, now);
      reasons.push({ kind: "overdue", text: late === 0 ? "Overdue since today" : `Overdue by ${plural(late, "day")}` });
    }
    for (const q of quizzes.values()) {
      if (q.member === r.membershipId && !q.passed) reasons.push({ kind: "quiz", text: `Quiz not passed after ${plural(q.tries, "try").replace("trys", "tries")}: ${q.lesson}` });
    }
    if (r.status === "not_started" && r.assignedAt && daysSince(r.assignedAt, now) >= QUIET_DAYS) {
      reasons.push({ kind: "quiet", text: `Not started, assigned ${daysSince(r.assignedAt, now)} days ago` });
    } else if (r.status === "in_progress" && r.lastActivity && daysSince(r.lastActivity, now) >= QUIET_DAYS) {
      reasons.push({ kind: "quiet", text: `No activity for ${daysSince(r.lastActivity, now)} days` });
    }
    if (r.status === "unassigned") reasons.push({ kind: "unassigned", text: "No training assigned" });
    if (reasons.length) items.push({ membershipId: r.membershipId, name: r.name, role: r.role, cohort: r.cohort, reasons });
  }
  return items.sort(
    (a, b) =>
      SEVERITY.indexOf(a.reasons[0]!.kind) - SEVERITY.indexOf(b.reasons[0]!.kind) ||
      b.reasons.length - a.reasons.length ||
      a.name.localeCompare(b.name),
  );
}

/** People with a deadline in the next `days` days who are not finished or already late. */
export function dueSoon(rows: ReportRow[], days = 7, now = Date.now()) {
  return rows
    .filter((r) => r.nextDue && !r.overdue && r.status !== "cleared" && Date.parse(r.nextDue) <= now + days * DAY)
    .sort((a, b) => a.nextDue!.localeCompare(b.nextDue!));
}

/** Head count at each stage, in journey order. */
export function statusCounts(rows: ReportRow[]) {
  return (Object.keys(STATUSES) as Status[]).map((status) => ({ status, label: STATUSES[status], count: rows.filter((r) => r.status === status).length }));
}

/** Average progress and certified count per cohort. People without assigned training don't pull the average down. */
export function cohortProgress(rows: ReportRow[]) {
  const groups = new Map<string, ReportRow[]>();
  for (const r of rows) {
    const key = r.cohort ?? "";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups]
    .map(([cohort, people]) => {
      const pcts = people.map((p) => p.percent).filter((p): p is number => p !== null);
      return {
        cohort: cohort || null,
        people: people.length,
        cleared: people.filter((p) => p.status === "cleared").length,
        average: pcts.length ? Math.floor(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null,
      };
    })
    .sort((a, b) => (a.cohort === null ? 1 : 0) - (b.cohort === null ? 1 : 0) || (a.cohort ?? "").localeCompare(b.cohort ?? ""));
}

/** Quizzes people most often miss on the first try: a hint that the lesson or a question needs work. */
export function hardestQuizzes(attempts: QuizAttempt[], limit = 5) {
  const first = new Map<string, QuizAttempt>();
  for (const a of attempts) {
    const cur = first.get(a.requirement_id);
    if (!cur || a.submitted_at < cur.submitted_at) first.set(a.requirement_id, a);
  }
  const lessons = new Map<string, { lesson: string; course: string; people: number; missed: number }>();
  for (const a of first.values()) {
    const l = lessons.get(a.lesson_id) ?? { lesson: a.lesson, course: a.course, people: 0, missed: 0 };
    l.people += 1;
    if (!a.passed) l.missed += 1;
    lessons.set(a.lesson_id, l);
  }
  return [...lessons.values()]
    .filter((l) => l.missed > 0)
    .sort((a, b) => b.missed / b.people - a.missed / a.people || b.people - a.people)
    .slice(0, limit);
}

/** The last `days` calendar days (YYYY-MM-DD, ending today) with how many different people trained. */
export function activityByDay(records: { membership_id: string; day: string }[], today: string, days = 14) {
  const end = Date.parse(`${today}T00:00:00Z`);
  const range = Array.from({ length: days }, (_, i) => new Date(end - (days - 1 - i) * DAY).toISOString().slice(0, 10));
  return range.map((day) => ({ day, people: new Set(records.filter((r) => r.day === day).map((r) => r.membership_id)).size }));
}

/** Different people who trained within the last 7 days, and in the 7 days before that. */
export function weeklyActive(records: { membership_id: string; day: string }[], today: string) {
  const end = Date.parse(`${today}T00:00:00Z`);
  const count = (from: number, to: number) =>
    new Set(records.filter((r) => { const ago = (end - Date.parse(`${r.day}T00:00:00Z`)) / DAY; return ago >= from && ago <= to; }).map((r) => r.membership_id)).size;
  return { current: count(0, 6), previous: count(7, 13) };
}
