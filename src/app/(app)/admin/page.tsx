import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadReport } from "@/lib/report.server";
import { filterReport, STATUSES, summarize } from "@/lib/report";
import { ROLE_LABEL } from "@/lib/roles";
import { formatDate, formatDateTime } from "@/lib/dates";
import { PageHeader, ProgressBar } from "@/components/ui";

export const metadata: Metadata = { title: "Admin dashboard" };

function Stat({ label, value, tone, href }: { label: string; value: number; tone: string; href: string }) {
  return (
    <Link href={href} className="card flex items-center gap-4 hover:border-forest">
      <span className={`h-12 w-2 rounded-full ${tone}`} aria-hidden="true" />
      <span>
        <span className="block font-bold text-muted">{label}</span>
        <span className="font-display text-4xl font-black text-forest">{value}</span>
      </span>
    </Link>
  );
}

const pick = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  await requireRole("admin");
  const sp = await searchParams;
  const filter = { role: pick(sp.role), cohort: pick(sp.cohort), status: pick(sp.status) };
  const supabase = await createClient();
  const [{ data: org }, report] = await Promise.all([supabase.from("organizations").select("name").maybeSingle(), loadReport()]);
  const counts = summarize(report.rows, report.openEvidence);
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
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Active learners" value={counts.activeLearners} tone="bg-forest" href="/admin" />
            <Stat label="Overdue" value={counts.overdueLearners} tone="bg-terracotta" href="/admin?status=overdue" />
            <Stat label="Waiting for review" value={counts.pendingReviews} tone="bg-slate-ink" href="/admin/reviews" />
            <Stat label="Field ready" value={counts.cleared} tone="bg-mint" href="/admin?status=cleared" />
          </div>

          <section className="card mt-6 space-y-4" aria-labelledby="team">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="team" className="text-2xl font-black text-forest">Team progress</h2>
              <a href={`/admin/report.csv${qs ? `?${qs}` : ""}`} className="btn-secondary btn-sm" download>Export CSV ({rows.length})</a>
            </div>
            <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Filter team">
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
              {qs && <Link href="/admin" className="min-h-11 py-2 font-bold text-forest underline underline-offset-4">Clear</Link>}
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
