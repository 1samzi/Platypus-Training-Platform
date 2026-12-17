import Link from "next/link";
import type { Member } from "@/lib/auth";
import { getMyClearances, getMyEnrollments, getMyEvidence, getMyLocks, lessonTitles } from "@/lib/learning.server";
import { nextDue, progressOf, resumeTarget, upcoming } from "@/lib/progress";
import { formatDate } from "@/lib/dates";
import { EmptyState, ProgressBar } from "@/components/ui";
import { DailyCard } from "@/components/daily-card";
import { NotificationList } from "@/components/notification-list";
import { getDailyCard } from "@/lib/library.server";
import { getNotifications, syncNotifications } from "@/lib/notifications.server";
import type { Notification } from "@/lib/notifications.server";

function Updates({ items }: { items: Notification[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="updates-heading" className="card">
      <div className="mb-1 flex items-center justify-between">
        <h2 id="updates-heading" className="text-2xl font-black text-forest">Updates</h2>
        <Link href="/notifications" className="font-bold text-forest underline underline-offset-4">All updates →</Link>
      </div>
      <NotificationList items={items} />
    </section>
  );
}

export async function LearnerProgressCard({ member }: { member: Member }) {
  // The layout syncs too, but renders in parallel with this page: sync first so new
  // reminders show on this load. Each reminder is created once, so repeating is safe.
  await syncNotifications();
  const [{ data: enrollments, error }, locks, evidence, clearances, daily, notes] = await Promise.all([
    getMyEnrollments(member.id),
    getMyLocks(),
    getMyEvidence(member.id),
    getMyClearances(member.id),
    getDailyCard(),
    getNotifications(10),
  ]);
  const unread = notes.filter((n) => !n.read_at).slice(0, 3);
  const locked = new Set(locks.keys());
  if (error) {
    return (
      <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">
        We could not load your training. Refresh the page to retry.
      </p>
    );
  }
  const progress = progressOf(enrollments);
  if (progress.total === 0 && enrollments.length === 0) {
    return (
      <div className="space-y-6">
        <section aria-labelledby="next-step" className="card space-y-4">
          <h2 id="next-step" className="text-2xl font-black text-forest">Your next step</h2>
          <EmptyState title="No training assigned">
            Your admin will assign your onboarding. When they do, your next lesson, due date and progress will
            appear here with a Start onboarding button.
          </EmptyState>
        </section>
        <DailyCard card={daily} />
      </div>
    );
  }
  const resume = resumeTarget(enrollments, locked);
  const due = nextDue(enrollments);
  const titles = lessonTitles(enrollments);
  const next = upcoming(enrollments, locked).slice(0, 3);
  const signOffs = enrollments.flatMap((e) =>
    e.requirements.filter((r) => r.lessons?.require_approval).map((r) => ({ r, course: e.course_versions?.title ?? "", ev: evidence.get(r.id) })),
  );
  const certificate = clearances.find((c) => !c.revoked_at);
  const cleared = !!certificate;
  const resumeInfo = resume ? titles.get(resume.requirementId) : null;

  return (
    <div className="space-y-6">
      {certificate && (
        <section aria-labelledby="certified-heading" className="card flex flex-col items-start gap-4 border-2 border-mint" data-testid="certified">
          <div>
            <p className="text-sm font-bold tracking-[0.2em] text-pink uppercase">Onboarding complete</p>
            <h2 id="certified-heading" className="text-2xl font-black text-forest">You’re certified</h2>
            <p className="text-muted">Cleared {formatDate(certificate.granted_at)}. Lessons, the library and daily cards stay here whenever you want a refresher.</p>
          </div>
          <Link href={`/certificate/${certificate.id}`} className="btn-primary">View certificate</Link>
        </section>
      )}
      <section aria-labelledby="progress-heading" className="card space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="progress-heading" className="text-2xl font-black text-forest">
            {progress.percent === null ? "No required lessons" : `${progress.percent}% complete`}
          </h2>
          {cleared && <span className="badge bg-mint-soft text-mint-ink">Field ready</span>}
          <p className="text-muted">
            {progress.completed} of {progress.total} required lessons
            {due && <> · next due <strong className="text-ink">{formatDate(due)}</strong></>}
          </p>
        </div>
        <ProgressBar value={progress.percent ?? 0} label="Training progress" />
        {resume ? (
          <Link href={`/lesson/${resume.requirementId}`} className="btn-primary w-full justify-between py-4 text-left sm:w-auto sm:min-w-96" data-testid="resume">
            <span className="flex flex-col">
              <span className="text-lg">{resume.started ? "Resume" : "Start onboarding"}</span>
              <span className="text-sm font-semibold">{resumeInfo?.title}</span>
            </span>
            <span aria-hidden="true">›</span>
          </Link>
        ) : (
          <p className="rounded-xl bg-mint-soft px-4 py-3 font-bold text-mint-ink">All assigned lessons are complete. Nice work.</p>
        )}
      </section>

      <Updates items={unread} />

      <DailyCard card={daily} />

      {next.length > 0 && (
        <section aria-labelledby="upcoming-heading" className="card">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="upcoming-heading" className="text-2xl font-black text-forest">Up next</h2>
            <Link href="/training" className="font-bold text-forest underline underline-offset-4">All training →</Link>
          </div>
          <ul className="divide-y divide-line">
            {next.map(({ req }) => {
              const info = titles.get(req.id)!;
              return (
                <li key={req.id}>
                  <Link href={`/lesson/${req.id}`} className="flex min-h-14 items-center justify-between gap-3 py-3">
                    <span>
                      <span className="block font-bold">{info.title}</span>
                      <span className="text-sm text-muted">{info.course}</span>
                    </span>
                    <span className="shrink-0 text-sm text-muted">{info.minutes} min</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {signOffs.length > 0 && (
        <section aria-labelledby="signoffs-heading" className="card">
          <h2 id="signoffs-heading" className="mb-2 text-2xl font-black text-forest">Sign-offs</h2>
          <ul className="divide-y divide-line">
            {signOffs.map(({ r, course, ev }) => {
              const label = r.approved_at
                ? { text: "Approved", cls: "bg-mint-soft text-mint-ink" }
                : ev?.status === "pending"
                  ? { text: "Submitted · waiting for review", cls: "bg-slate-soft text-slate-ink" }
                  : ev?.status === "changes_requested"
                    ? { text: "Revision requested", cls: "bg-terracotta-soft text-terracotta-ink" }
                    : { text: "Not submitted", cls: "bg-line text-muted" };
              return (
                <li key={r.id}>
                  <Link href={`/lesson/${r.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-3">
                    <span>
                      <span className="block font-bold">{r.lessons?.title}</span>
                      <span className="text-sm text-muted">{course}</span>
                    </span>
                    <span className={`badge ${label.cls}`}>{label.text}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
