import type { Metadata } from "next";
import Link from "next/link";
import { requireLearner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getMyEnrollments } from "@/lib/learning.server";
import { isOverdue, progressOf } from "@/lib/progress";
import { formatDate, formatDateTime } from "@/lib/dates";
import { EmptyState, PageHeader, ProgressBar } from "@/components/ui";

export const metadata: Metadata = { title: "Progress" };

export default async function Progress() {
  const member = await requireLearner();
  const { data: enrollments, error } = await getMyEnrollments(member.id);
  const supabase = await createClient();
  const { data: attempts } = await supabase
    .from("attempts")
    .select("id, score_points, max_points, passed, submitted_at, requirement_id")
    .eq("membership_id", member.id)
    .order("submitted_at", { ascending: false })
    .limit(20);

  const overall = progressOf(enrollments);
  const titles = new Map(enrollments.flatMap((e) => e.requirements.map((r) => [r.id, r.lessons?.title ?? "Lesson"] as const)));
  const remaining = enrollments.flatMap((e) =>
    e.requirements.filter((r) => r.required && !r.completed_at).map((r) => ({ r, e })),
  );

  return (
    <>
      <PageHeader eyebrow="Progress" title="Your progress" />
      {error && (
        <p role="alert" className="mb-6 rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">
          We could not load your progress. Refresh the page to retry.
        </p>
      )}
      {!error && enrollments.length === 0 ? (
        <EmptyState title="No training assigned">
          Completed lessons, quiz attempts and what remains before field clearance will show here.
        </EmptyState>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card space-y-4 lg:col-span-2" aria-labelledby="overall">
            <h2 id="overall" className="text-2xl font-black text-forest">
              {overall.percent === null ? "No required lessons" : `${overall.percent}% of required lessons complete`}
            </h2>
            <ProgressBar value={overall.percent ?? 0} label="Overall progress" />
            <p className="text-muted">{overall.completed} of {overall.total} required lessons. Optional lessons do not count.</p>
          </section>

          <section className="card space-y-3" aria-labelledby="remaining">
            <h2 id="remaining" className="text-xl font-black text-forest">Still to do</h2>
            {remaining.length === 0 ? (
              <p className="text-muted">Nothing required is left.</p>
            ) : (
              <ul className="divide-y divide-line">
                {remaining.map(({ r, e }) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                    <Link href={`/lesson/${r.id}`} className="font-bold text-forest underline-offset-4 hover:underline">
                      {r.lessons?.title}
                    </Link>
                    {e.due_at && (
                      <span className={`badge ${isOverdue(e.due_at, e.completed_at) ? "bg-terracotta-soft text-terracotta-ink" : "bg-slate-soft text-slate-ink"}`}>
                        {isOverdue(e.due_at, e.completed_at) ? "Overdue" : `Due ${formatDate(e.due_at)}`}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card space-y-3" aria-labelledby="attempts">
            <h2 id="attempts" className="text-xl font-black text-forest">Quiz attempts</h2>
            {attempts?.length ? (
              <ul className="divide-y divide-line">
                {attempts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="font-bold">{titles.get(a.requirement_id) ?? "Lesson"}</span>
                    <span className="text-sm">
                      {a.score_points}/{a.max_points}{" "}
                      <span className={a.passed ? "font-bold text-mint-ink" : "text-terracotta-ink"}>{a.passed ? "Passed" : "Not passed"}</span>{" "}
                      <span className="text-muted">· {formatDateTime(a.submitted_at)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No quiz attempts yet.</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}
