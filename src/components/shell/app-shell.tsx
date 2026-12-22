import Link from "next/link";
import type { Member } from "@/lib/auth";
import { ROLE_HOME, ROLE_LABEL } from "@/lib/roles";
import { Lockup, Wordmark } from "@/components/logo";
import { navFor } from "./nav-config";
import { Icon } from "./icons";
import { BottomLinks, RailLinks } from "./nav-links";
import { GameChips } from "@/components/game/stats";
import { initials } from "@/lib/game";

function Bell({ unread, className }: { unread: number; className: string }) {
  const label = unread > 0 ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Link href="/notifications" aria-label={label} className={`relative flex items-center justify-center rounded-full ${className}`} data-testid="bell">
      <Icon name="bell" />
      {unread > 0 && (
        <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-pink px-1 text-xs font-bold text-white" aria-hidden="true">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}

export function AppShell({
  member,
  unread = 0,
  game = null,
  children,
}: {
  member: Member;
  unread?: number;
  game?: { xp: number; streak: number } | null;
  children: React.ReactNode;
}) {
  const learner = member.role !== "admin";
  const nav = navFor(member.role);
  return (
    <div className="min-h-dvh lg:pl-64 print:pl-0">
      <a href="#main" className="sr-only z-50 rounded-lg bg-pink px-4 py-2 font-bold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>

      {/* Desktop: fixed left rail */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col overflow-y-auto border-r border-line bg-white px-4 py-5 lg:flex print:hidden" aria-label="Main">
        <Link href={ROLE_HOME[member.role]} className="mb-6 rounded-xl px-2 py-1">
          <Lockup />
        </Link>
        {member.role === "admin" && (
          <p className="-mt-3 mb-6 px-2 text-xs font-bold text-pink">Admin</p>
        )}
        <nav aria-label="Primary">
          <RailLinks items={nav.rail} />
        </nav>
        {learner && (
          <Link href="/notifications" className="mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium text-muted hover:bg-ivory hover:text-ink">
            <Icon name="bell" className="h-5 w-5" />
            Updates
            {unread > 0 && <span className="ml-auto rounded-full bg-pink px-2 py-0.5 text-xs font-bold text-white">{unread}<span className="sr-only"> unread</span></span>}
          </Link>
        )}
        <div className="mt-auto flex items-center gap-3 border-t border-line px-1 pt-4">
          <span className="flex h-9 w-9 shrink-0 text-sm items-center justify-center rounded-full bg-mint-soft font-bold text-forest" aria-hidden="true">
            {initials(member.display_name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink">{member.display_name}</p>
            <p className="text-xs text-muted">{ROLE_LABEL[member.role]}</p>
          </div>
          <form action="/auth/signout" method="post">
            <button type="submit" className="rounded-lg px-2 py-1.5 text-sm font-bold whitespace-nowrap text-muted underline-offset-4 hover:text-ink hover:underline">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* Top bar (all sizes): wordmark on phones; streak, XP, updates and you on the right. */}
      <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur-md print:hidden">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-10">
          <Link href={ROLE_HOME[member.role]} className="min-w-0 rounded-lg lg:hidden">
            <Wordmark />
          </Link>
          <span className="hidden text-sm font-bold text-muted lg:block">Internal training by Platypus Window Wash</span>
          <span className="flex shrink-0 items-center gap-2 sm:gap-3">
            {game && <GameChips game={game} />}
            {learner && <Bell unread={unread} className="h-10 w-10 text-forest hover:bg-ivory lg:hidden" />}
            <span
              className="hidden h-10 w-10 items-center justify-center rounded-full bg-mint-soft text-sm font-bold text-forest sm:flex"
              aria-label={member.display_name}
              role="img"
            >
              {initials(member.display_name)}
            </span>
          </span>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12 print:max-w-none print:p-0">
        {children}
      </main>

      <div aria-hidden="true" className="lg:hidden print:hidden" style={{ height: process.env.HOST_BADGE_SPACE }} />
      {/* Mobile: bottom navigation */}
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white lg:hidden print:hidden"
        style={{ paddingBottom: `calc(env(safe-area-inset-bottom) + ${process.env.HOST_BADGE_SPACE})` }}>
        <BottomLinks items={nav.bottom} />
      </nav>
    </div>
  );
}
