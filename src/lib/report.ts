import { progressOf, upcoming, isOverdue, type EnrollmentLite } from "@/lib/progress";

export type ReportEnrollment = Omit<EnrollmentLite, "requirements"> & {
  membership_id: string;
  required: boolean;
  course_title: string;
  requirements: (EnrollmentLite["requirements"][number] & { title: string })[];
};

export type ReportInput = {
  members: { id: string; name: string; email: string; role: "sales" | "tech"; cohort: string | null }[];
  enrollments: ReportEnrollment[];
  attempts: { membership_id: string; submitted_at: string }[];
  evidence: { membership_id: string; requirement_id: string; status: "pending" | "approved" | "changes_requested"; revision: number; submitted_at: string }[];
  clearedMemberIds: Set<string>;
  lockedEnrollmentIds: Set<string>;
  now?: number;
};

export const STATUSES = {
  unassigned: "Unassigned",
  not_started: "Not started",
  in_progress: "In progress",
  waiting_review: "Waiting for review",
  complete: "Complete",
  cleared: "Field ready",
} as const;
export type Status = keyof typeof STATUSES;

export type ReportRow = {
  membershipId: string;
  name: string;
  email: string;
  role: "sales" | "tech";
  cohort: string | null;
  /** When their oldest unfinished required course was assigned. */
  assignedAt: string | null;
  lastActivity: string | null;
  completed: number;
  total: number;
  percent: number | null;
  nextBlocker: string;
  nextDue: string | null;
  overdue: boolean;
  pendingReviews: number;
  status: Status;
};

const latest = (a: string | null, b: string | null | undefined) => (!b ? a : !a || b > a ? b : a);

export function buildReport(input: ReportInput): ReportRow[] {
  const now = input.now ?? Date.now();
  // Latest evidence revision per requirement.
  const latestEvidence = new Map<string, ReportInput["evidence"][number]>();
  for (const e of input.evidence) {
    const cur = latestEvidence.get(e.requirement_id);
    if (!cur || e.revision > cur.revision) latestEvidence.set(e.requirement_id, e);
  }

  return input.members.map((m) => {
    const mine = input.enrollments.filter((e) => e.membership_id === m.id);
    const p = progressOf(mine);
    let last: string | null = null;
    for (const e of mine) for (const r of e.requirements) last = latest(latest(last, r.last_opened_at), r.completed_at);
    for (const a of input.attempts) if (a.membership_id === m.id) last = latest(last, a.submitted_at);
    for (const ev of input.evidence) if (ev.membership_id === m.id) last = latest(last, ev.submitted_at);

    const pending = [...latestEvidence.values()].filter((e) => e.membership_id === m.id && e.status === "pending").length;
    const overdue = mine.some((e) => e.required && isOverdue(e.due_at, e.completed_at, now));
    const dues = mine.filter((e) => e.required && !e.completed_at && e.due_at).map((e) => e.due_at!).sort();

    const titles = new Map(mine.flatMap((e) => e.requirements.map((r) => [r.id, { title: r.title, course: e.course_title }] as const)));
    const nextUp = upcoming(mine.filter((e) => e.required), input.lockedEnrollmentIds).find((x) => x.req.required);
    let nextBlocker = "—";
    if (nextUp) {
      const t = titles.get(nextUp.req.id)!;
      const ev = latestEvidence.get(nextUp.req.id);
      nextBlocker =
        ev?.status === "pending" ? `Waiting for review: ${t.title}` : ev?.status === "changes_requested" ? `Revision requested: ${t.title}` : t.course === t.title ? t.title : `${t.course}: ${t.title}`;
    } else if (mine.some((e) => input.lockedEnrollmentIds.has(e.id) && !e.completed_at)) {
      nextBlocker = "Locked course";
    }

    let status: Status;
    if (mine.length === 0) status = "unassigned";
    else if (input.clearedMemberIds.has(m.id)) status = "cleared";
    else if (p.percent === 100 || (p.total === 0 && mine.length > 0)) status = "complete";
    else if (pending > 0) status = "waiting_review";
    else if (!last) status = "not_started";
    else status = "in_progress";

    return {
      membershipId: m.id,
      name: m.name,
      email: m.email,
      role: m.role,
      cohort: m.cohort,
      assignedAt: mine.filter((e) => e.required && !e.completed_at).map((e) => e.assigned_at).sort()[0] ?? null,
      lastActivity: last,
      completed: p.completed,
      total: p.total,
      percent: p.percent,
      nextBlocker,
      nextDue: dues[0] ?? null,
      overdue,
      pendingReviews: pending,
      status,
    };
  });
}

export type ReportFilter = { role?: string; cohort?: string; status?: string };

export function filterReport(rows: ReportRow[], f: ReportFilter): ReportRow[] {
  return rows.filter(
    (r) =>
      (!f.role || r.role === f.role) &&
      (!f.cohort || r.cohort === f.cohort) &&
      (!f.status || (f.status === "overdue" ? r.overdue : r.status === f.status)),
  );
}

export function summarize(rows: ReportRow[], openEvidence: number) {
  return {
    activeLearners: rows.length,
    overdueLearners: rows.filter((r) => r.overdue).length,
    pendingReviews: openEvidence,
    cleared: rows.filter((r) => r.status === "cleared").length,
  };
}

/** Neutralise values a spreadsheet would run as a formula (CSV injection). */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: ReportRow[]): string {
  const header = ["Name", "Email", "Role", "Cohort", "Status", "Overdue", "Progress %", "Completed", "Required", "Next blocker", "Next due", "Last activity", "Waiting for review"];
  const lines = rows.map((r) =>
    [
      r.name, r.email, r.role, r.cohort ?? "", STATUSES[r.status], r.overdue ? "yes" : "no",
      r.percent ?? "Unassigned", r.completed, r.total, r.nextBlocker, r.nextDue ?? "", r.lastActivity ?? "", r.pendingReviews,
    ].map(csvCell).join(","),
  );
  // BOM so Excel reads UTF-8 names correctly.
  return "﻿" + [header.join(","), ...lines].join("\r\n") + "\r\n";
}
