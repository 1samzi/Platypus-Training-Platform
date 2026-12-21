import Link from "next/link";
import type { AttentionItem, Reason, activityByDay, cohortProgress, hardestQuizzes, statusCounts, weeklyActive } from "@/lib/admin-insights";
import type { Certified, OpenInvite, PendingReview } from "@/lib/admin-insights.server";
import type { ReportRow } from "@/lib/report";
import { ROLE_LABEL } from "@/lib/roles";
import { formatDate } from "@/lib/dates";
import { initials } from "@/lib/game";

export function Panel({ id, title, hint, link, children }: { id: string; title: string; hint?: string; link?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="card flex min-w-0 flex-col gap-4" data-testid={id}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id={id} className="text-lg font-black text-ink">{title}</h2>
          {hint && <p className="text-sm text-muted">{hint}</p>}
        </div>
        {link && <Link href={link.href} className="shrink-0 pt-1 text-sm font-bold text-forest underline-offset-4 hover:underline">{link.label} →</Link>}
      </div>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted">{children}</p>;

const REASON_TONE: Record<Reason["kind"], string> = {
  overdue: "bg-terracotta-soft text-terracotta-ink",
  quiz: "bg-gold-soft text-gold-ink",
  quiet: "bg-slate-soft text-slate-ink",
  unassigned: "bg-line text-ink",
};

export function AttentionList({ items }: { items: AttentionItem[] }) {
  if (!items.length) return <Empty>Everyone is on track.</Empty>;
  const shown = items.slice(0, 6);
  return (
    <>
      <ul className="-my-1 divide-y divide-line">
        {shown.map((p) => (
          <li key={p.membershipId}>
            <Link href={`/admin/people/${p.membershipId}`} className="flex items-center gap-3 rounded-lg py-3 hover:bg-ivory sm:px-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mint-soft text-sm font-bold text-forest" aria-hidden="true">{initials(p.name)}</span>
              <span className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
                <span className="block min-w-0">
                  <span className="block truncate text-sm font-bold text-ink">{p.name}</span>
                  <span className="block truncate text-xs text-muted">{ROLE_LABEL[p.role]}{p.cohort ? ` · ${p.cohort}` : ""}</span>
                </span>
                <span className="mt-1.5 flex flex-wrap gap-1 sm:mt-0 sm:justify-end">
                  {p.reasons.slice(0, 2).map((r) => <span key={r.text} className={`badge ${REASON_TONE[r.kind]}`}>{r.text}</span>)}
                  {p.reasons.length > 2 && <span className="badge bg-line text-ink">+{p.reasons.length - 2} more</span>}
                </span>
              </span>
              <span className="text-muted" aria-hidden="true">›</span>
            </Link>
          </li>
        ))}
      </ul>
      {items.length > shown.length && <p className="text-sm text-muted">And {items.length - shown.length} more in Team progress below.</p>}
    </>
  );
}

export function ReviewQueue({ reviews, total }: { reviews: PendingReview[]; total: number }) {
  if (!reviews.length) return <Empty>Nothing is waiting for you.</Empty>;
  return (
    <>
      <ul className="-my-1 divide-y divide-line">
        {reviews.map((r) => (
          <li key={r.id} className="py-3">
            <span className="block text-sm font-bold text-ink">{r.memberships?.display_name}</span>
            <span className="block text-xs text-muted">{r.requirements?.lessons?.title} · submitted {formatDate(r.submitted_at)}</span>
          </li>
        ))}
      </ul>
      {total > reviews.length && <p className="text-sm text-muted">And {total - reviews.length} more.</p>}
      <Link href="/admin/reviews" className="btn-primary mt-auto self-start">Review sign-offs</Link>
    </>
  );
}

const dayLabel = (day: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-CA", { ...opts, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

/** Different people training each day: one series, bars from zero, exact values on hover, focus and in the table. */
export function ActivityChart({ days, week }: { days: ReturnType<typeof activityByDay>; week: ReturnType<typeof weeklyActive> }) {
  const max = Math.max(...days.map((d) => d.people));
  // A round, whole-number top so the middle gridline is also a whole number of people.
  const top = Math.max(2, max <= 10 ? Math.ceil(max / 2) * 2 : Math.ceil(max / 10) * 10);
  const diff = week.current - week.previous;
  return (
    <>
      <p className="text-sm text-muted">
        <span className="font-display text-3xl font-black text-ink">{week.current}</span>{" "}
        {week.current === 1 ? "person" : "people"} trained in the last 7 days
        {" · "}{diff === 0 ? "same as the week before" : `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than the week before`}
      </p>
      <div className="flex gap-2" aria-hidden="true">
        <div className="flex h-40 w-5 flex-col justify-between text-right text-xs leading-none text-muted tabular-nums">
          <span>{top}</span><span>{top / 2}</span><span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative my-1.5 h-[9.25rem]">
            <span className="absolute inset-x-0 top-0 border-t border-line" />
            <span className="absolute inset-x-0 top-1/2 border-t border-line" />
            <span className="absolute inset-x-0 bottom-0 border-t border-[#8a9794]" />
            <div className="absolute inset-0 flex">
              {days.map((d, i) => (
                <div key={d.day} className="group relative flex h-full flex-1 items-end justify-center" data-testid="activity-bar" data-people={d.people}>
                  <span className="w-full max-w-6 rounded-t bg-forest transition-opacity group-hover:opacity-75" style={{ height: `${(d.people / top) * 100}%`, marginInline: 2 }} />
                  <span className={`pointer-events-none absolute top-0 z-10 hidden rounded-lg bg-ink px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block ${i < 3 ? "left-0" : i > days.length - 4 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>
                    <strong>{d.people}</strong> {d.people === 1 ? "person" : "people"} · {dayLabel(d.day, { weekday: "short", month: "short", day: "numeric" })}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex text-center text-xs text-muted">
            {days.map((d, i) => (
              <span key={d.day} className="flex-1 whitespace-nowrap">
                {/* Every other day so labels never collide, always including today. */}
                {(days.length - 1 - i) % 2 === 0 ? dayLabel(d.day, { day: "numeric" }) : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-bold text-forest">Show as a table</summary>
        <table className="mt-2 w-full max-w-xs text-left tabular-nums">
          <thead className="text-muted"><tr><th scope="col" className="py-1 font-medium">Day</th><th scope="col" className="py-1 text-right font-medium">People</th></tr></thead>
          <tbody className="divide-y divide-line">
            {days.map((d) => <tr key={d.day}><td className="py-1">{dayLabel(d.day, { weekday: "short", month: "short", day: "numeric" })}</td><td className="py-1 text-right">{d.people}</td></tr>)}
          </tbody>
        </table>
      </details>
    </>
  );
}

function Meter({ value, max }: { value: number; max: number }) {
  return (
    <span className="block h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
      <span className="block h-full rounded-full bg-forest" style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </span>
  );
}

export function StageList({ counts }: { counts: ReturnType<typeof statusCounts> }) {
  const total = counts.reduce((n, c) => n + c.count, 0);
  return (
    <ul className="space-y-1">
      {counts.map((c) => (
        <li key={c.status}>
          <Link href={`/admin?status=${c.status}#team`} className="block rounded-lg px-1 py-1.5 hover:bg-ivory">
            <span className="mb-1 flex justify-between text-sm"><span className="text-ink">{c.label}</span><span className="font-bold text-ink tabular-nums">{c.count}</span></span>
            <Meter value={c.count} max={total} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function CohortList({ cohorts }: { cohorts: ReturnType<typeof cohortProgress> }) {
  if (!cohorts.length) return <Empty>No learners yet.</Empty>;
  return (
    <ul className="space-y-4">
      {cohorts.map((c) => (
        <li key={c.cohort ?? "none"}>
          <span className="mb-1 flex justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-bold text-ink">{c.cohort ?? "No cohort"}</span>
            <span className="font-bold text-ink tabular-nums">{c.average === null ? "—" : `${c.average}%`}</span>
          </span>
          <Meter value={c.average ?? 0} max={100} />
          <span className="mt-1 block text-xs text-muted">{c.people} {c.people === 1 ? "person" : "people"} · {c.cleared} field ready</span>
        </li>
      ))}
    </ul>
  );
}

export function QuizList({ quizzes }: { quizzes: ReturnType<typeof hardestQuizzes> }) {
  if (!quizzes.length) return <Empty>No missed quizzes yet.</Empty>;
  return (
    <ul className="-my-1 divide-y divide-line">
      {quizzes.map((q) => (
        <li key={`${q.course}-${q.lesson}`} className="flex items-center justify-between gap-3 py-3">
          <span className="min-w-0">
            <span className="block text-sm font-bold text-ink">{q.lesson}</span>
            <span className="block text-xs text-muted">{q.course}</span>
          </span>
          <span className="shrink-0 text-right text-xs text-muted"><strong className="block text-sm text-ink tabular-nums">{q.missed} of {q.people}</strong>missed it first try</span>
        </li>
      ))}
    </ul>
  );
}

export function DueList({ rows }: { rows: ReportRow[] }) {
  if (!rows.length) return <Empty>No deadlines in the next 7 days.</Empty>;
  return (
    <ul className="-my-1 divide-y divide-line">
      {rows.slice(0, 5).map((r) => (
        <li key={r.membershipId}>
          <Link href={`/admin/people/${r.membershipId}`} className="flex items-center justify-between gap-3 rounded-lg py-3 hover:bg-ivory">
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-ink">{r.name}</span>
              <span className="block text-xs text-muted">{r.percent ?? 0}% complete</span>
            </span>
            <span className="badge shrink-0 bg-slate-soft text-slate-ink">Due {formatDate(r.nextDue)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function CertifiedList({ items }: { items: Certified[] }) {
  if (!items.length) return <Empty>No one is certified yet.</Empty>;
  return (
    <ul className="-my-1 divide-y divide-line">
      {items.map((c) => (
        <li key={c.id}>
          <Link href={`/certificate/${c.id}`} className="flex items-center justify-between gap-3 rounded-lg py-3 hover:bg-ivory">
            <span className="min-w-0 truncate text-sm font-bold text-ink">{c.memberships?.display_name}</span>
            <span className="shrink-0 text-xs text-muted">{formatDate(c.granted_at)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function InviteList({ invites, now }: { invites: OpenInvite[]; now: number }) {
  if (!invites.length) return <Empty>No open invitations.</Empty>;
  return (
    <ul className="-my-1 divide-y divide-line">
      {invites.map((i) => {
        const expired = Date.parse(i.expires_at) < now;
        return (
          <li key={i.id} className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-ink">{i.display_name}</span>
              <span className="block text-xs text-muted">{ROLE_LABEL[i.role]}</span>
            </span>
            <span className={`badge shrink-0 ${expired ? "bg-terracotta-soft text-terracotta-ink" : "bg-slate-soft text-slate-ink"}`}>{expired ? "Expired" : "Expires"} {formatDate(i.expires_at)}</span>
          </li>
        );
      })}
    </ul>
  );
}
