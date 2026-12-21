import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadReport } from "@/lib/report.server";
import { filterReport, STATUSES, summarize } from "@/lib/report";
import { ROLE_LABEL } from "@/lib/roles";
import { formatDate, formatDateTime } from "@/lib/dates";
import { PageHeader, ProgressBar } from "@/components/ui";
import { loadInsights } from "@/lib/admin-insights.server";
import { activityByDay, cohortProgress, dueSoon, hardestQuizzes, needsAttention, statusCounts, weeklyActive } from "@/lib/admin-insights";
import { ActivityChart, AttentionList, CertifiedList, CohortList, DueList, InviteList, Panel, QuizList, ReviewQueue, StageList } from "@/components/admin/dashboard-panels";

export const metadata: Metadata = { title: "Admin dashboard" };

const STAT_ICON = {
  people: <><circle cx="9" cy="8" r="3.2" /><path d="M3 19.5c.6-3.4 3-5.3 6-5.3s5.4 1.9 6 5.3" /><circle cx="17" cy="9" r="2.4" /><path d="M16.5 14.2c2.3.2 4 1.8 4.5 4.3" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  clipboard: <><path d="M9 4.5h6v2.5H9zM7.5 5.5H6v15h12v-15h-1.5" /><path d="m9 13.5 2.2 2.2 4-4.2" /></>,
  ribbon: <><circle cx="12" cy="9" r="5.5" /><path d="m9 13.8-1.5 7 4.5-2.5 4.5 2.5-1.5-7" /></>,
};

function Stat({ label, value, tone, icon, href }: { label: string; value: number; tone: string; icon: keyof typeof STAT_ICON; href: string }) {
  return (
    <Link href={href} className="card group flex flex-col p-4 transition-colors hover:border-forest sm:p-4">
      <span className="flex items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{STAT_ICON[icon]}</svg>
        </span>
        <span className="min-w-0">
          <span className="block font-display text-lg leading-6 font-black text-ink tabular-nums">{value}</span>
          <span className="block text-xs text-muted sm:text-sm">{label}</span>
        </span>
      </span>
      <span className="mt-3 hidden items-center justify-between border-t border-dashed border-line pt-3 text-sm text-muted group-hover:text-forest sm:flex">
        View details <span aria-hidden="true">→</span>
      </span>
    </Link>
  );
}

/** One clock reading per request, shared by every panel. */
const requestTime = () => Date.now();

const pick = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  await requireRole("admin");
  const sp = await searchParams;
  const filter = { role: pick(sp.role), cohort: pick(sp.cohort), status: pick(sp.status) };
  const supabase = await createClient();
  const [{ data: org }, report, insights] = await Promise.all([supabase.from("organizations").select("name").maybeSingle(), loadReport(), loadInsights()]);
  const counts = summarize(report.rows, report.openEvidence);
  const now = requestTime();
  const rows = filterReport(report.rows, filter);
  const qs = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();

  return (
    <>
      <PageHeader eyebrow={org?.name ?? "Admin"} title="Admin dashboard">
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/admin/people" className="btn-primary">Invite member</Link>
          <Link href="/admin/paths" className="btn-secondary">Assign training</Link>
        </div>
      </PageHeader>

      {report.failed ? (
        <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">We could not load the dashboard. Refresh the page to retry.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Stat label="Active learners" value={counts.activeLearners} tone="bg-forest text-white" icon="people" href="/admin#team" />
            <Stat label="Overdue" value={counts.overdueLearners} tone="bg-terracotta-soft text-terracotta-ink" icon="clock" href="/admin?status=overdue#team" />
            <Stat label="Waiting for review" value={counts.pendingReviews} tone="bg-slate-soft text-slate-ink" icon="clipboard" href="/admin/reviews" />
            <Stat label="Field ready" value={counts.cleared} tone="bg-mint-soft text-mint-ink" icon="ribbon" href="/admin?status=cleared#team" />
          </div>

          {insights.failed ? (
            <p role="alert" className="mt-6 rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">Some dashboard panels could not load. Refresh the page to retry.</p>
          ) : (
            <div className="mt-6 grid gap-6 *:min-w-0 lg:grid-cols-6">
              <div className="grid lg:col-span-4">
                <Panel id="attention" title="Needs attention" hint="Overdue, stuck on a quiz, gone quiet for a week, or without training">
                  <AttentionList items={needsAttention(report.rows, insights.attempts, now)} />
                </Panel>
              </div>
              <div className="grid lg:col-span-2">
                <Panel id="review-queue" title="Sign-offs to review" hint="Oldest first">
                  <ReviewQueue reviews={insights.reviews} total={report.openEvidence} />
                </Panel>
              </div>
              <div className="grid lg:col-span-4">
                <Panel id="activity" title="Training activity" hint="People who trained each day, last 14 days">
                  <ActivityChart days={activityByDay(insights.activity, insights.today)} week={weeklyActive(insights.activity, insights.today)} />
                </Panel>
              </div>
              <div className="grid lg:col-span-2">
                <Panel id="stages" title="Where everyone is" hint="Learners at each stage">
                  <StageList counts={statusCounts(report.rows)} />
                </Panel>
              </div>
              <div className="grid lg:col-span-2">
                <Panel id="cohort-progress" title="Cohort progress" hint="Average of required lessons" link={{ href: "/leaderboard", label: "Leaderboard" }}>
                  <CohortList cohorts={cohortProgress(report.rows)} />
                </Panel>
              </div>
              <div className="grid lg:col-span-2">
                <Panel id="hard-quizzes" title="Quizzes people miss" hint="A high share can mean the lesson needs work">
                  <QuizList quizzes={hardestQuizzes(insights.attempts)} />
                </Panel>
              </div>
              <div className="grid lg:col-span-2">
                <Panel id="due-soon" title="Due in the next 7 days">
                  <DueList rows={dueSoon(report.rows, 7, now)} />
                </Panel>
              </div>
              <div className="grid lg:col-span-3">
                <Panel id="certified" title="Recently certified">
                  <CertifiedList items={insights.certified} />
                </Panel>
              </div>
              <div className="grid lg:col-span-3">
                <Panel id="open-invites" title="Open invitations" link={{ href: "/admin/people", label: "People" }}>
                  <InviteList invites={insights.invites} now={now} />
                </Panel>
              </div>
            </div>
          )}

          <section className="card mt-6 space-y-4" aria-labelledby="team">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="team" className="scroll-mt-24 text-lg font-black text-ink">Team progress</h2>
              <a href={`/admin/report.csv${qs ? `?${qs}` : ""}`} className="btn-secondary btn-sm" download>Export CSV ({rows.length})</a>
            </div>
            <form method="get" action="/admin#team" className="flex flex-wrap items-end gap-3" aria-label="Filter team">
              <div>
                <label htmlFor="f-role" className="field-label">Role</label>
                <select id="f-role" name="role" defaultValue={filter.role} className="field-input">
                  <option value="">All</option>
                  <option value="sales">Sales reps</option>
                  <option value="tech">Technicians</option>
                </select>
              </div>
              <div>
                <label htmlFor="f-cohort" className="field-label">Cohort</label>
                <select id="f-cohort" name="cohort" defaultValue={filter.cohort} className="field-input">
                  <option value="">All</option>
                  {report.cohorts.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="f-status" className="field-label">Status</label>
                <select id="f-status" name="status" defaultValue={filter.status} className="field-input">
                  <option value="">All</option>
                  <option value="overdue">Overdue</option>
                  {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <button type="submit" className="btn-secondary">Apply</button>
              {qs && <Link href="/admin#team" className="min-h-11 py-2 font-bold text-forest underline underline-offset-4">Clear</Link>}
            </form>

            {rows.length === 0 ? (
              <p className="text-muted">No one matches these filters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[48rem] text-left">
                  <thead className="text-sm text-muted">
                    <tr>
                      <th scope="col" className="py-2 pr-4">Name</th>
                      <th scope="col" className="py-2 pr-4">Progress</th>
                      <th scope="col" className="py-2 pr-4">Status</th>
                      <th scope="col" className="py-2 pr-4">Next blocker</th>
                      <th scope="col" className="py-2 pr-4">Due</th>
                      <th scope="col" className="py-2">Last activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r) => (
                      <tr key={r.membershipId} className="align-top" data-testid={`report-${r.name}`}>
                        <td className="py-3 pr-4">
                          <Link href={`/admin/people/${r.membershipId}`} className="font-bold text-forest underline-offset-4 hover:underline">{r.name}</Link>
                          <span className="block text-sm text-muted">{ROLE_LABEL[r.role]}{r.cohort ? ` · ${r.cohort}` : ""}</span>
                        </td>
                        <td className="w-40 py-3 pr-4">
                          {r.percent === null ? (
                            <span className="text-muted">Unassigned</span>
                          ) : (
                            <>
                              <span className="text-sm font-bold">{r.percent}%</span>
                              <ProgressBar value={r.percent} label={`${r.name} progress`} />
                            </>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <span className="flex flex-wrap gap-1">
                            <span className={`badge ${r.status === "cleared" || r.status === "complete" ? "bg-mint-soft text-mint-ink" : r.status === "waiting_review" ? "bg-slate-soft text-slate-ink" : "bg-line text-ink"}`}>
                              {STATUSES[r.status]}
                            </span>
                            {r.overdue && <span className="badge bg-terracotta-soft text-terracotta-ink">Overdue</span>}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-sm">{r.nextBlocker}</td>
                        <td className="py-3 pr-4 text-sm">{r.nextDue ? formatDate(r.nextDue) : "—"}</td>
                        <td className="py-3 text-sm text-muted">{r.lastActivity ? formatDateTime(r.lastActivity) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
