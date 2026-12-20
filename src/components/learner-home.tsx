import Link from "next/link";
import type { Member } from "@/lib/auth";
import { getMyClearances, getMyEnrollments, getMyEvidence, getMyLocks, getMyPaths, lessonTitles } from "@/lib/learning.server";
import { nextDue, progressOf, resumeTarget } from "@/lib/progress";
import { getLeaderboard, getMyGame } from "@/lib/game.server";
import { earnedBadges } from "@/lib/game";
import { StatTiles } from "@/components/game/stats";
import { TrailCard, buildTrails } from "@/components/game/trail";
import { BadgeMedal } from "@/components/game/badge-medal";
import { LeaderboardList } from "@/components/game/leaderboard";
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
  const [{ data: enrollments, error }, locks, evidence, clearances, daily, notes, paths, game, board] = await Promise.all([
    getMyEnrollments(member.id),
    getMyLocks(),
    getMyEvidence(member.id),
    getMyClearances(member.id),
    getDailyCard(),
    getNotifications(10),
    getMyPaths(member.id),
    getMyGame(),
    getLeaderboard(),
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
  const role = member.role === "tech" ? "tech" : member.role === "sales" ? "sales" : null;
  const trails = buildTrails(enrollments, paths, locked, game, role);
  const badges = earnedBadges(game);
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
      <StatTiles game={game} percent={progress.percent} />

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

      {trails.map((t) => <TrailCard key={t.key} trail={t} />)}

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="badges-heading" className="card space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 id="badges-heading" className="text-2xl font-black text-forest">Badges</h2>
            <Link href="/progress#badges" className="font-bold text-forest underline underline-offset-4">All badges →</Link>
          </div>
          {badges.length ? (
            <ul className="flex flex-wrap gap-3" aria-label="Badges you have earned">
              {badges.map((b) => (
                <li key={b.code} className="flex w-20 flex-col items-center gap-1.5 text-center">
                  <BadgeMedal badge={b} />
                  <span className="text-xs leading-tight font-bold text-ink">{b.name}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">Finish your first lesson to earn <strong className="text-ink">First Squeegee</strong>.</p>
          )}
          <p className="text-sm text-muted">{badges.length} of {game?.badges.length ?? 0} earned</p>
        </section>

        {board?.cohort && board.rows.length > 0 && (
          <section aria-labelledby="board-heading" className="card space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 id="board-heading" className="text-2xl font-black text-forest">Leaderboard</h2>
              <Link href="/leaderboard" className="font-bold text-forest underline underline-offset-4">Full board →</Link>
            </div>
            <p className="-mt-2 text-sm text-muted">{board.cohort.label}</p>
            <LeaderboardList rows={board.rows} compact />
          </section>
        )}
      </div>

      <Updates items={unread} />

      <DailyCard card={daily} />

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
