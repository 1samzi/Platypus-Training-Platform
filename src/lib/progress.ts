export type ReqLite = {
  id: string;
  required: boolean;
  completed_at: string | null;
  last_opened_at: string | null;
  position: number;
};

export type EnrollmentLite = {
  id: string;
  /** False when only optional path items include this course. */
  required?: boolean;
  assigned_at: string;
  due_at: string | null;
  completed_at: string | null;
  requirements: ReqLite[];
};

/** Distinct completed required lessons ÷ assigned required lessons, floored (engineering.md). */
export function progressOf(enrollments: EnrollmentLite[]) {
  const required = enrollments.filter((e) => e.required !== false).flatMap((e) => e.requirements.filter((r) => r.required));
  const total = required.length;
  const completed = required.filter((r) => r.completed_at).length;
  const percent = total === 0 ? null : completed === total ? 100 : Math.floor((completed / total) * 100);
  return { completed, total, percent };
}

/** Ordered list of unfinished lessons across assignments (earliest due first, then assignment order). */
export function upcoming(enrollments: EnrollmentLite[], locked: ReadonlySet<string> = new Set()) {
  const sorted = enrollments.filter((e) => !locked.has(e.id)).sort((a, b) => {
    const da = a.due_at ? Date.parse(a.due_at) : Infinity;
    const db = b.due_at ? Date.parse(b.due_at) : Infinity;
    return da - db || Date.parse(a.assigned_at) - Date.parse(b.assigned_at);
  });
  return sorted.flatMap((e) =>
    [...e.requirements].sort((a, b) => a.position - b.position).filter((r) => !r.completed_at).map((r) => ({ enrollment: e, req: r })),
  );
}

/** Where "Resume" goes: the most recently opened unfinished lesson, else the next unfinished one. */
export function resumeTarget(enrollments: EnrollmentLite[], locked: ReadonlySet<string> = new Set()) {
  const open = upcoming(enrollments, locked);
  const opened = open.filter((x) => x.req.last_opened_at).sort((a, b) => Date.parse(b.req.last_opened_at!) - Date.parse(a.req.last_opened_at!));
  const target = opened[0] ?? open[0] ?? null;
  return target ? { requirementId: target.req.id, started: opened.length > 0 } : null;
}

export function nextDue(enrollments: EnrollmentLite[]): string | null {
  const dues = enrollments.filter((e) => !e.completed_at && e.due_at).map((e) => e.due_at!);
  return dues.sort()[0] ?? null;
}

export function isOverdue(dueAt: string | null, completedAt: string | null, now = Date.now()) {
  return Boolean(dueAt && !completedAt && Date.parse(dueAt) < now);
}
