import type { Metadata } from "next";
import Link from "next/link";
import { requireLearner } from "@/lib/auth";
import { getMyEnrollments } from "@/lib/learning.server";
import { isOverdue, progressOf } from "@/lib/progress";
import { formatDate } from "@/lib/dates";
import { EmptyState, PageHeader, ProgressBar } from "@/components/ui";
import { lessonState, StatusDot } from "@/components/lesson-status";

export const metadata: Metadata = { title: "Training" };

export default async function Training() {
  const member = await requireLearner();
  const { data: enrollments, error } = await getMyEnrollments(member.id);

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
          Assigned courses and lessons will be listed here with durations and due dates.
        </EmptyState>
      )}
      <div className="space-y-6">
        {enrollments.map((e) => {
          const p = progressOf([e]);
          const overdue = isOverdue(e.due_at, e.completed_at);
          return (
            <details key={e.id} open className="card group p-0 sm:p-0">
              <summary className="flex cursor-pointer list-none flex-col gap-3 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-black text-forest">{e.course_versions?.title}</h2>
                    <p className="mt-1 flex flex-wrap gap-2 text-sm">
                      {e.completed_at ? (
                        <span className="badge bg-mint-soft text-mint-ink">Complete</span>
                      ) : overdue ? (
                        <span className="badge bg-terracotta-soft text-terracotta-ink">Overdue · was due {formatDate(e.due_at)}</span>
                      ) : e.due_at ? (
                        <span className="badge bg-slate-soft text-slate-ink">Due {formatDate(e.due_at)}</span>
                      ) : null}
                      <span className="text-muted">{p.completed} of {p.total} required lessons</span>
                    </p>
                  </div>
                  <span className="text-sm font-bold text-forest group-open:hidden">Show lessons ▾</span>
                  <span className="hidden text-sm font-bold text-forest group-open:inline">Hide lessons ▴</span>
                </div>
                <ProgressBar value={p.percent ?? 0} label={`${e.course_versions?.title} progress`} />
              </summary>
              <ol className="divide-y divide-line border-t border-line">
                {e.requirements.map((r) => (
                  <li key={r.id}>
                    <Link href={`/lesson/${r.id}`} className="flex min-h-16 items-center gap-4 px-5 py-3 hover:bg-ivory sm:px-6">
                      <StatusDot state={lessonState(r)} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{r.lessons?.title}</span>
                        <span className="text-sm text-muted">
                          {r.lessons?.minutes} min · {r.required ? "Required" : "Optional"}
                        </span>
                      </span>
                      <span aria-hidden="true" className="text-muted">›</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </details>
          );
        })}
      </div>
    </>
  );
}
