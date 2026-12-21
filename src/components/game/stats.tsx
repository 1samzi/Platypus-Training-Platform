import Link from "next/link";
import type { Game } from "@/lib/game";

type Tile = { label: string; value: React.ReactNode; suffix?: string; icon: React.ReactNode; tone: string; testid: string; href: string };

const I = {
  bolt: <path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z" />,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.3 12.2 2.5 2.5 5-5.2" /></>,
  flame: <path d="M12 3.5c2.8 3.4 5.5 5.6 5.5 9.5a5.5 5.5 0 0 1-11 0c0-2.6 1.6-3.9 2.6-5.7.9 1.6 2 1.9 2.8 1.1.4-1.7.1-3.1.1-4.9Z" />,
  ribbon: <><circle cx="12" cy="9" r="5.5" /><path d="m9 13.8-1.5 7 4.5-2.5 4.5 2.5-1.5-7" /></>,
};

/** The four headline numbers: XP, courses, streak and overall progress. */
export function StatTiles({ game, percent }: { game: Game | null; percent: number | null }) {
  const tiles: Tile[] = [
    { label: "Total XP", value: (game?.xp ?? 0).toLocaleString("en-CA"), icon: I.bolt, tone: "bg-gold-soft text-gold-ink", testid: "stat-xp", href: "/progress#badges" },
    { label: "Courses complete", value: game?.courses_cleared ?? 0, suffix: `/${game?.courses_total ?? 0}`, icon: I.check, tone: "bg-forest text-white", testid: "stat-courses", href: "/training" },
    { label: "Training streak", value: `${game?.streak ?? 0} ${game?.streak === 1 ? "day" : "days"}`, icon: I.flame, tone: "bg-pink-soft text-pink", testid: "stat-streak", href: "/progress" },
    { label: "Training progress", value: `${percent ?? 0}%`, icon: I.ribbon, tone: "bg-slate-soft text-slate-ink", testid: "stat-progress", href: "/progress" },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-label="Your stats">
      {tiles.map((t) => (
        <li key={t.label} data-testid={t.testid}>
          <Link href={t.href} className="card group flex h-full flex-col p-4 transition-colors hover:border-forest sm:p-4">
            <span className="flex items-center gap-3">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${t.tone}`} aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{t.icon}</svg>
              </span>
              <span className="min-w-0">
                <span className="block font-display text-lg leading-6 font-black text-ink tabular-nums">
                  {t.value}
                  {t.suffix && <span className="font-medium text-muted">{t.suffix}</span>}
                </span>
                <span className="block text-xs text-muted sm:text-sm">{t.label}</span>
              </span>
            </span>
            <span className="mt-3 hidden items-center justify-between border-t border-dashed border-line pt-3 text-sm text-muted group-hover:text-forest sm:flex">
              View details <span aria-hidden="true">→</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Header chips: current streak and total XP. */
export function GameChips({ game }: { game: { xp: number; streak: number } }) {
  return (
    <span className="flex items-center gap-2" data-testid="game-chips">
      <span className="chip bg-pink-soft text-ink" title="Training streak">
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-pink" fill="currentColor" aria-hidden="true">{I.flame}</svg>
        {game.streak}d<span className="sr-only"> training streak</span>
      </span>
      <span className="chip bg-gold-soft text-gold-ink" title="Total XP">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">{I.bolt}</svg>
        {game.xp.toLocaleString("en-CA")} XP
      </span>
    </span>
  );
}
