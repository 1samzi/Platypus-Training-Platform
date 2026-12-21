import Link from "next/link";
import { Icon } from "@/components/shell/icons";
import { STATE_LABEL, type TrailNode } from "@/components/game/trail";

const TILE = ["bg-forest text-white", "bg-pink-soft text-pink", "bg-slate-soft text-slate-ink", "bg-gold-soft text-gold-ink"];

function Status({ node }: { node: TrailNode }) {
  const label =
    node.state === "current" && !node.started ? "Up next"
    : node.state === "open" && node.started ? "In progress"
    : STATE_LABEL[node.state];
  const dot =
    node.state === "complete" ? "bg-mint"
    : node.state === "locked" || label === "Not started" ? "bg-slate-ink/40"
    : "bg-pink";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2 py-1 text-xs font-medium whitespace-nowrap text-ink">
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

const COLS = "sm:grid-cols-[minmax(0,1fr)_11rem_7.5rem_1rem]";

/** The learner's courses at a glance: name, progress and status, unfinished first. */
export function ContinueLearning({ nodes, children }: { nodes: TrailNode[]; children: React.ReactNode }) {
  // Capped so the card stays short as assignments grow; Training lists everything.
  const shown = [...nodes.filter((n) => n.state !== "complete"), ...nodes.filter((n) => n.state === "complete")].slice(0, 5);
  return (
    <section aria-labelledby="continue-heading" className="card min-w-0 space-y-4" data-testid="continue-learning">
      <div className="flex items-center justify-between gap-3">
        <h2 id="continue-heading" className="text-lg font-black text-ink">Continue learning</h2>
        <Link href="/training" className="btn-secondary btn-sm">See all</Link>
      </div>
      {children}
      <div>
        <div className={`hidden gap-4 rounded-lg bg-ivory px-3 py-2.5 text-sm text-muted sm:grid ${COLS}`} aria-hidden="true">
          <span>Course name</span><span>Progress</span><span>Status</span><span />
        </div>
        <ul className="divide-y divide-dashed divide-line">
          {shown.map((n, i) => {
            const cls = `grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-lg px-1 py-3 sm:px-3 ${COLS}`;
            const row = (
              <>
                <span className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${n.state === "locked" ? "bg-line text-muted" : TILE[i % TILE.length]}`}>
                    <Icon name={n.state === "locked" ? "lock" : "training"} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm leading-snug font-bold text-ink">{n.title}</span>
                    <span className="block text-xs text-muted">
                      {n.minutes} min{n.xp != null && <> · {n.xp.toLocaleString("en-CA")} XP</>}
                    </span>
                  </span>
                </span>
                <span className="order-last col-span-2 flex items-center gap-3 sm:order-none sm:col-span-1">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
                    <span className="block h-full rounded-full bg-mint" style={{ width: `${n.percent}%` }} />
                  </span>
                  <span className="w-9 text-right text-xs text-muted tabular-nums">{n.percent}%</span>
                </span>
                <span><Status node={n} /></span>
                <span className="hidden text-muted sm:block" aria-hidden="true">{n.href ? "›" : ""}</span>
              </>
            );
            return (
              <li key={n.key} data-testid="continue-row">
                {n.href ? <Link href={n.href} className={`${cls} hover:bg-ivory`}>{row}</Link> : <div className={cls}>{row}</div>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** Circular progress around the learner's initials. */
export function ProgressRing({ percent, label, children }: { percent: number; label: string; children: React.ReactNode }) {
  const r = 44;
  const len = 2 * Math.PI * r;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="relative h-28 w-28">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" fill="none" strokeWidth="6" aria-hidden="true">
        <circle cx="50" cy="50" r={r} className="stroke-line" />
        {percent > 0 && <circle cx="50" cy="50" r={r} className="stroke-mint" strokeLinecap="round" strokeDasharray={`${(len * percent) / 100} ${len}`} />}
      </svg>
      <span className="absolute inset-4 flex items-center justify-center rounded-full bg-mint-soft font-display text-2xl font-bold text-forest" aria-hidden="true">{children}</span>
    </div>
  );
}
