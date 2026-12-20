import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UuidSchema } from "@/lib/validation";
import { ROLE_LABEL, isRole } from "@/lib/roles";
import { progressOf, isOverdue } from "@/lib/progress";
import { formatDate, formatDateTime } from "@/lib/dates";
import { PageHeader, ProgressBar } from "@/components/ui";
import { RevokeClearanceForm } from "./revoke-form";
import { getMemberGame } from "@/lib/game.server";
import { earnedBadges, formatXp } from "@/lib/game";
import { BadgeGrid } from "@/components/game/badge-medal";

export const metadata: Metadata = { title: "Learner history" };

type Enr = {
  id: string; required: boolean; assigned_at: string; due_at: string | null; completed_at: string | null;
  course_versions: { title: string; number: number } | null;
  requirements: {
    id: string; position: number; required: boolean; completed_at: string | null; last_opened_at: string | null;
    lessons: { title: string; require_approval: boolean } | null;
    attempts: { id: string; score_points: number; max_points: number; passed: boolean; submitted_at: string }[];
    evidence: { id: string; revision: number; status: string; submitted_at: string; reviews: { decision: string; comments: string }[] }[];
  }[];
};

export default async function LearnerHistory({ params }: PageProps<"/admin/people/[id]">) {
  await requireRole("admin");
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data: m } = await supabase
    .from("memberships")
    .select("id, display_name, email, role, active, joined_at, cohort_members(cohorts(label))")
    .eq("id", id)
    .maybeSingle<{ id: string; display_name: string; email: string; role: string; active: boolean; joined_at: string | null; cohort_members: { cohorts: { label: string } | null }[] }>();
  if (!m) notFound();

  const [{ data: enrollments }, { data: paths }, { data: clearances }] = await Promise.all([
    supabase
      .from("enrollments")
      .select("id, required, assigned_at, due_at, completed_at, course_versions(title, number), requirements(id, position, required, completed_at, last_opened_at, lessons(title, require_approval), attempts(id, score_points, max_points, passed, submitted_at), evidence(id, revision, status, submitted_at, reviews(decision, comments)))")
      .eq("membership_id", id)
      .order("assigned_at")
      .returns<Enr[]>(),
    supabase.from("path_enrollments").select("id, due_at, completed_at, path_versions(title, number)").eq("membership_id", id)
      .returns<{ id: string; due_at: string | null; completed_at: string | null; path_versions: { title: string; number: number } | null }[]>(),
    supabase.from("clearances").select("id, path_enrollment_id, granted_at, revoked_at, revoke_reason").eq("membership_id", id).order("granted_at"),
  ]);
  const all = enrollments ?? [];
  const p = progressOf(all);
  const game = m.role === "admin" ? null : await getMemberGame(m.id);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-sm text-muted">
        <Link href="/admin" className="font-bold text-forest underline-offset-4 hover:underline">Dashboard</Link> › {m.display_name}
      </nav>
      <PageHeader title={m.display_name}>
        <p className="text-muted">
          {isRole(m.role) ? ROLE_LABEL[m.role] : m.role}
          {m.cohort_members[0]?.cohorts?.label ? ` · ${m.cohort_members[0].cohorts.label}` : ""} · {m.email}
          {!m.active && " · deactivated"}
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/admin/paths" className="btn-secondary btn-sm">Assign a path</Link>
          <Link href="/admin/reviews" className="btn-secondary btn-sm">Review submissions</Link>
        </div>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <section className="card space-y-3" aria-labelledby="overall">
            <h2 id="overall" className="text-xl font-black text-forest">
              {p.percent === null ? "Unassigned" : `${p.percent}% of required lessons`}
            </h2>
            <ProgressBar value={p.percent ?? 0} label="Overall progress" />
            <p className="text-sm text-muted">{p.completed} of {p.total} required lessons complete</p>
          </section>
          {game && (
            <section className="card space-y-3" aria-labelledby="game-heading" data-testid="member-game">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="game-heading" className="text-xl font-black text-forest">XP and badges</h2>
                <p className="text-sm text-muted">
                  <strong className="text-ink">{formatXp(game.xp)}</strong> · {earnedBadges(game).length} of {game.badges.length} badges ·
                  {" "}{game.streak}-day streak (best {game.best_streak})
                </p>
              </div>
              <BadgeGrid badges={game.badges} />
            </section>
          )}
          {all.map((e) => {
            const ep = progressOf([{ ...e, required: true }]);
            return (
              <details key={e.id} className="card" open={!e.completed_at}>
                <summary className="cursor-pointer list-none">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-lg font-black text-forest">{e.course_versions?.title} <span className="text-sm font-normal text-muted">v{e.course_versions?.number}{e.required ? "" : " · optional"}</span></span>
                    <span className="flex gap-2 text-sm">
                      {e.completed_at ? <span className="badge bg-mint-soft text-mint-ink">Complete {formatDate(e.completed_at)}</span>
                        : isOverdue(e.due_at, e.completed_at) ? <span className="badge bg-terracotta-soft text-terracotta-ink">Overdue</span>
                        : e.due_at ? <span className="badge bg-slate-soft text-slate-ink">Due {formatDate(e.due_at)}</span> : null}
                      <span className="text-muted">{ep.completed}/{ep.total}</span>
                    </span>
                  </div>
                </summary>
                <table className="mt-3 w-full text-left text-sm">
                  <thead className="text-muted"><tr><th scope="col" className="py-2 pr-3">Lesson</th><th scope="col" className="py-2 pr-3">Status</th><th scope="col" className="py-2">Attempts and sign-off</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {[...e.requirements].sort((a, b) => a.position - b.position).map((r) => (
                      <tr key={r.id} className="align-top">
                        <td className="py-2 pr-3 font-semibold">{r.lessons?.title}{!r.required && <span className="font-normal text-muted"> (optional)</span>}</td>
                        <td className="py-2 pr-3">{r.completed_at ? `Complete ${formatDate(r.completed_at)}` : r.last_opened_at ? "In progress" : "Not started"}</td>
                        <td className="py-2">
                          {[...r.attempts].sort((a, b) => a.submitted_at.localeCompare(b.submitted_at)).map((a, i) => (
                            <span key={a.id} className="block">Quiz #{i + 1}: {a.score_points}/{a.max_points} <span className={a.passed ? "font-bold text-mint-ink" : "text-terracotta-ink"}>{a.passed ? "passed" : "not passed"}</span> <span className="text-muted">{formatDateTime(a.submitted_at)}</span></span>
                          ))}
                          {[...r.evidence].sort((a, b) => a.revision - b.revision).map((ev) => (
                            <span key={ev.id} className="block">
                              Sign-off rev {ev.revision}: {ev.status === "approved" ? "approved" : ev.status === "pending" ? "waiting for review" : "revision requested"}
                              {ev.reviews[0]?.comments ? ` — “${ev.reviews[0].comments}”` : ""}
                            </span>
                          ))}
                          {!r.attempts.length && !r.evidence.length && "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            );
          })}
        </div>

        <aside className="space-y-4">
          <section className="card space-y-3" aria-labelledby="paths-h">
            <h2 id="paths-h" className="text-xl font-black text-forest">Paths and clearance</h2>
            {!paths?.length && <p className="text-muted">No paths assigned.</p>}
            <ul className="space-y-3">
              {paths?.map((pe) => {
                const history = (clearances ?? []).filter((c) => c.path_enrollment_id === pe.id);
                const active = history.find((c) => !c.revoked_at);
                return (
                  <li key={pe.id} className="space-y-1 rounded-xl border border-line p-3">
                    <p className="font-bold">{pe.path_versions?.title} <span className="text-sm font-normal text-muted">v{pe.path_versions?.number}</span></p>
                    {active ? (
                      <>
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="badge bg-mint-soft text-mint-ink">Field ready since {formatDate(active.granted_at)}</span>
                          <Link href={`/certificate/${active.id}`} className="font-bold text-forest underline underline-offset-4">Certificate</Link>
                        </span>
                        <RevokeClearanceForm clearanceId={active.id} membershipId={m.id} />
                      </>
                    ) : pe.completed_at ? (
                      <span className="badge bg-mint-soft text-mint-ink">Complete</span>
                    ) : (
                      <span className="text-sm text-muted">In progress{pe.due_at ? ` · due ${formatDate(pe.due_at)}` : ""}</span>
                    )}
                    {history.filter((c) => c.revoked_at).map((c) => (
                      <p key={c.id} className="text-sm text-terracotta-ink">
                        Clearance revoked {formatDate(c.revoked_at)}: {c.revoke_reason}{" "}
                        <Link href={`/certificate/${c.id}`} className="underline">Certificate</Link>
                      </p>
                    ))}
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
