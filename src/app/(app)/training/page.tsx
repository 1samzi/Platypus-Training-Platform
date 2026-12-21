import type { Metadata } from "next";
import Link from "next/link";
import { requireLearner } from "@/lib/auth";
import { getMyClearances, getMyEnrollments, getMyLocks, getMyPaths, lockMessage, type MyEnrollment } from "@/lib/learning.server";
import { isOverdue, progressOf } from "@/lib/progress";
import { formatDate } from "@/lib/dates";
import { EmptyState, PageHeader, ProgressBar } from "@/components/ui";
import { Icon } from "@/components/shell/icons";
import { lessonState, StatusDot } from "@/components/lesson-status";

export const metadata: Metadata = { title: "Training" };

function CourseCard({ e, optional, blockedBy }: { e: MyEnrollment; optional: boolean; blockedBy?: string[] }) {
  const p = progressOf([{ ...e, required: true }]);
  const overdue = isOverdue(e.due_at, e.completed_at);
  const locked = !!blockedBy;
  return (
    <details open={!locked && !e.completed_at} className={`group rounded-2xl border border-line ${locked ? "bg-ivory" : "bg-white"}`} data-testid={`course-${e.course_versions?.title}`}>
      <summary className="flex cursor-pointer list-none flex-col gap-2 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-black text-ink">
              {locked && <Icon name="lock" className="h-5 w-5 shrink-0 text-muted" />}
              {e.course_versions?.title}
            </h3>
            <p className="mt-1 flex flex-wrap gap-2 text-sm">
              {e.completed_at ? (
                <span className="badge bg-mint-soft text-mint-ink">Complete</span>
              ) : overdue ? (
                <span className="badge bg-terracotta-soft text-terracotta-ink">Overdue · was due {formatDate(e.due_at)}</span>
              ) : e.due_at ? (
                <span className="badge bg-slate-soft text-slate-ink">Due {formatDate(e.due_at)}</span>
              ) : null}
              <span className="text-muted">{optional ? "Optional" : "Required"} · {p.completed} of {p.total} lessons</span>
            </p>
          </div>
          <span className="text-sm font-bold text-forest group-open:hidden">Show lessons ▾</span>
          <span className="hidden text-sm font-bold text-forest group-open:inline">Hide lessons ▴</span>
        </div>
        {locked ? (
          <p className="text-sm font-semibold text-slate-ink">{lockMessage(blockedBy)}</p>
        ) : (
          <ProgressBar value={p.percent ?? 0} label={`${e.course_versions?.title} progress`} />
        )}
      </summary>
      <ol className="divide-y divide-line border-t border-line">
        {e.requirements.map((r) => {
          const row = (
            <>
              <StatusDot state={lessonState(r)} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{r.lessons?.title}</span>
                <span className="text-sm text-muted">
                  {r.lessons?.minutes} min · {r.required ? "Required" : "Optional"}
                  {r.lessons?.require_approval ? " · needs sign-off" : ""}
                </span>
              </span>
            </>
          );
          return (
            <li key={r.id}>
              {locked ? (
                <div className="flex min-h-16 items-center gap-4 px-4 py-3 text-muted sm:px-5" aria-disabled="true">{row}</div>
              ) : (
                <Link href={`/lesson/${r.id}`} className="flex min-h-16 items-center gap-4 px-4 py-3 hover:bg-ivory sm:px-5">
                  {row}
                  <span aria-hidden="true" className="text-muted">›</span>
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

export default async function Training() {
  const member = await requireLearner();
  const [{ data: enrollments, error }, locks, paths, clearances] = await Promise.all([
    getMyEnrollments(member.id),
    getMyLocks(),
    getMyPaths(member.id),
    getMyClearances(member.id),
  ]);
  const byId = new Map(enrollments.map((e) => [e.id, e]));
  const inPaths = new Set(paths.flatMap((p) => p.path_enrollment_items.map((i) => i.enrollment_id)));
  const loose = enrollments.filter((e) => !inPaths.has(e.id));

  return (
    <>
      <PageHeader eyebrow="Training" title="Your training" />
      {error && (
        <p role="alert" className="mb-6 rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">
          We could not load your training. Refresh the page to retry.
        </p>
      )}
      {!error && enrollments.length === 0 && (
        <EmptyState title="No training assigned">
          Your paths and courses will be listed here with durations, due dates and what unlocks each one.
        </EmptyState>
      )}
      <div className="space-y-8">
        {paths.map((p) => {
          const items = [...p.path_enrollment_items]
            .sort((a, b) => (a.path_items?.position ?? 0) - (b.path_items?.position ?? 0))
            .map((i) => ({ e: byId.get(i.enrollment_id), required: i.path_items?.required ?? true }))
            .filter((x): x is { e: MyEnrollment; required: boolean } => !!x.e);
          const prog = progressOf(items.filter((x) => x.required).map((x) => x.e));
          const cleared = clearances.some((c) => c.path_enrollment_id === p.id && !c.revoked_at);
          const minutes = items.reduce((sum, x) => sum + x.e.requirements.reduce((s, r) => s + (r.lessons?.minutes ?? 0), 0), 0);
          return (
            <section key={p.id} aria-labelledby={`path-${p.id}`} className="card space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id={`path-${p.id}`} className="text-lg font-black text-ink">{p.path_versions?.title}</h2>
                  <p className="mt-1 flex flex-wrap gap-2 text-sm text-muted">
                    <span>{items.length} courses · about {minutes} min</span>
                    {p.due_at && !p.completed_at && <span>· due {formatDate(p.due_at)}</span>}
                  </p>
                </div>
                {cleared ? (
                  <span className="badge bg-mint-soft text-mint-ink">Field ready</span>
                ) : p.completed_at ? (
                  <span className="badge bg-mint-soft text-mint-ink">Complete</span>
                ) : (
                  <span className="text-sm font-bold text-forest">{prog.percent ?? 0}% complete</span>
                )}
              </div>
              {p.path_versions?.description && <p className="text-muted">{p.path_versions.description}</p>}
              <ProgressBar value={prog.percent ?? 0} label={`${p.path_versions?.title} progress`} />
              <div className="space-y-3">
                {items.map(({ e, required }) => (
                  <CourseCard key={e.id} e={e} optional={!required} blockedBy={locks.get(e.id)} />
                ))}
              </div>
            </section>
          );
        })}
        {loose.length > 0 && (
          <section aria-labelledby="other-courses" className="card space-y-3">
            <h2 id="other-courses" className="text-lg font-black text-ink">{paths.length ? "Other courses" : "Courses"}</h2>
            {loose.map((e) => (
              <CourseCard key={e.id} e={e} optional={!e.required} blockedBy={locks.get(e.id)} />
            ))}
          </section>
        )}
      </div>
    </>
  );
}
