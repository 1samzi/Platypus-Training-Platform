import Link from "next/link";
import type { MyEnrollment, MyPath } from "@/lib/learning.server";
import type { Game } from "@/lib/game";
import { formatXp } from "@/lib/game";

type NodeState = "complete" | "current" | "open" | "locked";

type TrailNode = {
  key: string;
  title: string;
  minutes: number;
  xp: number | null;
  state: NodeState;
  started: boolean;
  href: string | null;
};

export type TrailData = {
  key: string;
  title: string;
  subtitle: string;
  cleared: number;
  total: number;
  role: "sales" | "tech" | null;
  nodes: TrailNode[];
  bonus: { xp: number; done: boolean; label: string } | null;
};

const STATE_LABEL: Record<NodeState, string> = {
  complete: "Complete",
  current: "In progress",
  open: "Not started",
  locked: "Locked",
};

/** First unfinished lesson of a course (or its first lesson once done, for review). */
function courseHref(e: MyEnrollment) {
  const next = e.requirements.find((r) => !r.completed_at) ?? e.requirements[0];
  return next ? `/lesson/${next.id}` : null;
}

function nodesFor(enrollments: MyEnrollment[], locked: ReadonlySet<string>, game: Game | null): TrailNode[] {
  let currentTaken = false;
  return enrollments.map((e) => {
    const done = Boolean(e.completed_at);
    const isLocked = !done && locked.has(e.id);
    const started = e.requirements.some((r) => r.completed_at || r.last_opened_at);
    let state: NodeState = done ? "complete" : isLocked ? "locked" : "open";
    if (state === "open" && !currentTaken) {
      state = "current";
      currentTaken = true;
    }
    return {
      key: e.id,
      title: e.course_versions?.title ?? "Course",
      minutes: e.requirements.reduce((n, r) => n + (r.lessons?.minutes ?? 0), 0),
      xp: game?.course_xp[e.id] ?? null,
      state,
      started,
      href: isLocked ? null : courseHref(e),
    };
  });
}

/** Groups assignments into trails: one per path (in path order), plus any courses assigned on their own. */
export function buildTrails(
  enrollments: MyEnrollment[],
  paths: MyPath[],
  locked: ReadonlySet<string>,
  game: Game | null,
  role: "sales" | "tech" | null,
): TrailData[] {
  const byId = new Map(enrollments.map((e) => [e.id, e]));
  const inPath = new Set<string>();
  const trails: TrailData[] = paths.map((p) => {
    const items = [...p.path_enrollment_items]
      .sort((a, b) => (a.path_items?.position ?? 0) - (b.path_items?.position ?? 0))
      .map((i) => byId.get(i.enrollment_id))
      .filter((e): e is MyEnrollment => Boolean(e));
    items.forEach((e) => inPath.add(e.id));
    const nodes = nodesFor(items, locked, game);
    const clears = p.path_versions?.grants_clearance;
    return {
      key: p.id,
      title: p.path_versions?.title ?? "Training path",
      subtitle: p.path_versions?.description || (clears ? "Completing this path clears you for field work" : "Training path"),
      cleared: nodes.filter((n) => n.state === "complete").length,
      total: nodes.length,
      role,
      nodes,
      bonus: game?.path_xp[p.id] != null
        ? { xp: game.path_xp[p.id]!, done: Boolean(p.completed_at), label: clears ? "Field ready" : "Path complete" }
        : null,
    };
  });
  const loose = enrollments.filter((e) => !inPath.has(e.id));
  if (loose.length) {
    const nodes = nodesFor(loose, locked, game);
    trails.push({
      key: "courses",
      title: trails.length ? "Other training" : "Your training",
      subtitle: "Courses assigned to you",
      cleared: nodes.filter((n) => n.state === "complete").length,
      total: nodes.length,
      role,
      nodes,
      bonus: null,
    });
  }
  return trails;
}

function NodeCircle({ state, index }: { state: NodeState | "bonus" | "bonus-done"; index: number }) {
  const base = "relative z-10 flex h-16 w-16 items-center justify-center rounded-full sm:h-[4.5rem] sm:w-[4.5rem]";
  if (state === "complete") {
    return (
      <span className={`${base} bg-linear-to-br from-[#3aa76d] to-mint text-white shadow-[0_0_0_7px_rgba(116,201,138,0.22)]`}>
        <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 12.5 4 4 8-9" /></svg>
      </span>
    );
  }
  if (state === "current") {
    return (
      <span className={`${base} trail-current bg-linear-to-br from-pink to-[#e84f7e] text-white`}>
        <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7" fill="currentColor" aria-hidden="true"><path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.4-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8Z" /></svg>
      </span>
    );
  }
  if (state === "locked") {
    return (
      <span className={`${base} bg-line/70 text-muted shadow-[0_0_0_7px_rgba(231,225,214,0.45)]`}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>
      </span>
    );
  }
  if (state === "bonus" || state === "bonus-done") {
    const done = state === "bonus-done";
    return (
      <span className={`${base} ${done ? "bg-linear-to-br from-[#e8892f] to-gold text-white shadow-[0_0_0_7px_rgba(242,177,52,0.25)]" : "border-2 border-dashed border-gold bg-gold-soft text-gold-ink"}`}>
        <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 4.5h8v5a4 4 0 0 1-8 0zM8 6.5H5.5a2.5 2.5 0 0 0 2.6 3.4M16 6.5h2.5a2.5 2.5 0 0 1-2.6 3.4M12 13.5v3M8.5 20h7M9.5 20l.5-3.5h4l.5 3.5" /></svg>
      </span>
    );
  }
  return (
    <span className={`${base} border-2 border-forest/15 bg-white font-display text-xl font-black text-forest`}>
      {index + 1}
    </span>
  );
}

function XpChip({ xp, muted }: { xp: number; muted?: boolean }) {
  return (
    <span
      className={`absolute -top-2 left-1/2 z-20 ml-3 rounded-full px-2 py-0.5 text-xs font-extrabold whitespace-nowrap shadow-sm ${
        muted ? "bg-line text-muted" : "bg-forest text-gold"
      }`}
      aria-hidden="true"
    >
      +{xp}
    </span>
  );
}

const NODE_TEXT: Record<NodeState, string> = {
  complete: "text-mint-ink",
  current: "text-pink",
  open: "text-muted",
  locked: "text-muted",
};

export function TrailCard({ trail }: { trail: TrailData }) {
  const pct = trail.total ? Math.round((trail.cleared / trail.total) * 100) : 0;
  const steps = trail.nodes.length + (trail.bonus ? 1 : 0);
  return (
    <section className="card" aria-labelledby={`trail-${trail.key}`} data-testid="trail">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-pink-soft text-pink" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              {trail.role === "tech" ? (
                <path d="M8 3.5v17M16 3.5v17M8 7.5h8M8 12h8M8 16.5h8" />
              ) : (
                <path d="M6 20.5V4.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v16M4 20.5h16M14.5 12.5h.01" />
              )}
            </svg>
          </span>
          <div className="min-w-0">
            <h2 id={`trail-${trail.key}`} className="text-xl font-black text-ink sm:text-2xl">{trail.title}</h2>
            <p className="text-sm text-muted">{trail.subtitle}</p>
          </div>
        </div>
        <div className="flex w-full items-center gap-3 sm:w-56">
          <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-line/70" role="progressbar" aria-label={`${trail.title} progress`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span className="block h-full rounded-full bg-pink" style={{ width: `${pct}%` }} />
          </span>
          <span className="text-sm font-extrabold text-ink tabular-nums">{trail.cleared}/{trail.total}</span>
        </div>
      </div>

      <ol className="-mx-5 mt-6 flex snap-x overflow-x-auto px-5 pt-3 pb-2 sm:-mx-7 sm:px-7" aria-label={`${trail.title}: ${trail.cleared} of ${trail.total} courses complete`}>
        {trail.nodes.map((n, i) => {
          const label = n.state === "current" && !n.started ? "Up next" : STATE_LABEL[n.state];
          const inner = (
            <>
              <span className="relative">
                <NodeCircle state={n.state} index={i} />
                {n.xp != null && <XpChip xp={n.xp} muted={n.state === "locked"} />}
              </span>
              <span className="mt-3 block text-center text-sm leading-snug font-extrabold text-ink">
                <span className="sr-only">Course {i + 1} of {trail.nodes.length}: </span>
                {i + 1}. {n.title}
              </span>
              <span className={`mt-0.5 block text-center text-xs font-bold ${NODE_TEXT[n.state]}`}>
                {label}{n.minutes ? <> • {n.minutes} min</> : null}
                {n.xp != null && <span className="sr-only">, {formatXp(n.xp)}</span>}
              </span>
            </>
          );
          return (
            <li key={n.key} className="relative flex w-36 shrink-0 snap-start flex-col items-center px-2 sm:w-44" data-testid="trail-node" data-state={n.state}>
              {i < steps - 1 && <span aria-hidden="true" className={`absolute top-[2.75rem] left-1/2 h-0 w-full border-t-[3px] border-dashed sm:top-[3rem] ${n.state === "complete" ? "border-mint" : "border-line"}`} />}
              {n.href ? (
                <Link href={n.href} className="group flex flex-col items-center rounded-2xl p-1 transition-transform hover:-translate-y-0.5">
                  {inner}
                </Link>
              ) : (
                <span className="flex flex-col items-center p-1" aria-disabled="true">{inner}</span>
              )}
            </li>
          );
        })}
        {trail.bonus && (
          <li className="relative flex w-36 shrink-0 snap-start flex-col items-center px-2 sm:w-44" data-testid="trail-bonus">
            <span className="flex flex-col items-center p-1">
              <span className="relative">
                <NodeCircle state={trail.bonus.done ? "bonus-done" : "bonus"} index={0} />
                <XpChip xp={trail.bonus.xp} muted={!trail.bonus.done} />
              </span>
              <span className="mt-3 block text-center text-sm leading-snug font-extrabold text-ink">{trail.bonus.label}</span>
              <span className={`mt-0.5 block text-center text-xs font-bold ${trail.bonus.done ? "text-mint-ink" : "text-muted"}`}>
                {trail.bonus.done ? "Complete" : "Path bonus"}
                <span className="sr-only">, {formatXp(trail.bonus.xp)}</span>
              </span>
            </span>
          </li>
        )}
      </ol>
    </section>
  );
}
