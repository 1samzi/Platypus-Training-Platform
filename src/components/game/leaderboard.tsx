import Link from "next/link";
import type { LeaderRow } from "@/lib/game";
import { initials } from "@/lib/game";
import { ROLE_LABEL } from "@/lib/roles";

const MEDAL = ["bg-linear-to-br from-[#e8892f] to-gold text-white", "bg-linear-to-br from-[#9aa7a3] to-[#cdd5d2] text-white", "bg-linear-to-br from-[#b4734a] to-[#d9a27c] text-white"];

/** Cohort ranking by XP. `compact` shows the top three plus you. */
export function LeaderboardList({ rows, compact = false, linkMembers = false }: { rows: LeaderRow[]; compact?: boolean; linkMembers?: boolean }) {
  const shown = compact ? rows.filter((r, i) => i < 3 || r.is_me) : rows;
  return (
    <ol className="space-y-2" data-testid="leaderboard">
      {shown.map((r) => {
        const body = (
          <>
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-sm font-black ${r.rank <= 3 ? MEDAL[r.rank - 1] : "bg-line/70 text-muted"}`}>
              {r.rank}
            </span>
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${r.is_me ? "bg-pink text-white" : "bg-mint-soft text-forest"}`} aria-hidden="true">
              {initials(r.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-extrabold text-ink">
                {r.name}
                {r.is_me && <span className="ml-2 rounded-full bg-pink-soft px-2 py-0.5 text-xs font-bold text-forest">You</span>}
              </span>
              <span className="text-xs text-muted">
                {ROLE_LABEL[r.role]} · {r.badges} badge{r.badges === 1 ? "" : "s"}{r.streak > 0 ? ` · ${r.streak}-day streak` : ""}
              </span>
            </span>
            <span className="chip shrink-0 bg-forest text-white tabular-nums">
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-gold" fill="currentColor" aria-hidden="true"><path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z" /></svg>
              {r.xp.toLocaleString("en-CA")}<span className="sr-only"> XP</span>
            </span>
          </>
        );
        const cls = `flex items-center gap-3 rounded-2xl px-3 py-2.5 ${r.is_me ? "bg-pink-soft/60 ring-1 ring-pink/30" : "bg-ivory"}`;
        return (
          <li key={`${r.rank}-${r.name}`} data-testid="leader-row" data-me={r.is_me ? "true" : undefined}>
            {linkMembers && r.member_id ? <Link href={`/admin/people/${r.member_id}`} className={`${cls} hover:ring-1 hover:ring-forest/20`}>{body}</Link> : <div className={cls}>{body}</div>}
          </li>
        );
      })}
    </ol>
  );
}
