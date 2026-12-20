import type { Metadata } from "next";
import Link from "next/link";
import { requireLearner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getMyClearances, getMyEnrollments, getMyEvidence, getMyPaths } from "@/lib/learning.server";
import { isOverdue, progressOf } from "@/lib/progress";
import { formatDate, formatDateTime } from "@/lib/dates";
import { EmptyState, PageHeader, ProgressBar } from "@/components/ui";
import { getMyGame } from "@/lib/game.server";
import { earnedBadges, formatXp } from "@/lib/game";
import { BadgeGrid } from "@/components/game/badge-medal";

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

  const [paths, clearances, evidence, game] = await Promise.all([getMyPaths(member.id), getMyClearances(member.id), getMyEvidence(member.id), getMyGame()]);
  const byId = new Map(enrollments.map((e) => [e.id, e]));
  const clearing = paths.filter((p) => p.path_versions?.grants_clearance);
  const feedback = enrollments.flatMap((e) =>
    e.requirements.filter((r) => evidence.get(r.id)?.comments).map((r) => ({ r, ev: evidence.get(r.id)! })),
  );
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
      {game && (
        <section id="badges" className="card mb-6 scroll-mt-24 space-y-4" aria-labelledby="badges-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="badges-title" className="text-2xl font-black text-forest">Badges</h2>
            <p className="text-muted">
              <strong className="text-ink">{formatXp(game.xp)}</strong> · {earnedBadges(game).length} of {game.badges.length} badges ·
              best streak {game.best_streak} {game.best_streak === 1 ? "day" : "days"}
            </p>
          </div>
          <BadgeGrid badges={game.badges} />
        </section>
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

          {clearing.length > 0 && (
            <section className="card space-y-3 lg:col-span-2" aria-labelledby="clearance">
              <h2 id="clearance" className="text-xl font-black text-forest">Field clearance</h2>
              <ul className="space-y-3">
                {clearing.map((p) => {
                  const active = clearances.find((c) => c.path_enrollment_id === p.id && !c.revoked_at);
                  const left = p.path_enrollment_items
                    .filter((i) => i.path_items?.required)
                    .flatMap((i) => byId.get(i.enrollment_id)?.requirements.filter((r) => r.required && !r.completed_at) ?? []);
                  return (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">{p.path_versions?.title}</span>
                      {active ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="badge bg-mint-soft text-mint-ink">Field ready since {formatDate(active.granted_at)}</span>
                          <Link href={`/certificate/${active.id}`} className="btn-secondary btn-sm">View certificate</Link>
                        </span>
                      ) : (
                        <span className="badge bg-slate-soft text-slate-ink">
                          {left.length} required lesson{left.length === 1 ? "" : "s"} left{left.some((r) => r.lessons?.require_approval) ? ", including a sign-off" : ""}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {feedback.length > 0 && (
            <section className="card space-y-3 lg:col-span-2" aria-labelledby="feedback">
              <h2 id="feedback" className="text-xl font-black text-forest">Feedback from your reviewer</h2>
              <ul className="divide-y divide-line">
                {feedback.map(({ r, ev }) => (
                  <li key={r.id} className="py-3">
                    <Link href={`/lesson/${r.id}`} className="font-bold text-forest underline-offset-4 hover:underline">{r.lessons?.title}</Link>
                    <span className={`badge ml-2 ${ev.status === "approved" ? "bg-mint-soft text-mint-ink" : ev.status === "pending" ? "bg-slate-soft text-slate-ink" : "bg-terracotta-soft text-terracotta-ink"}`}>
                      {ev.status === "approved" ? "Approved" : ev.status === "pending" ? "Resubmitted" : "Revision requested"}
                    </span>
                    <p className="mt-1">{ev.comments}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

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
