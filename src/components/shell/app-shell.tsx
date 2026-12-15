import Link from "next/link";
import type { Member } from "@/lib/auth";
import { ROLE_HOME, ROLE_LABEL } from "@/lib/roles";
import { Wordmark } from "@/components/logo";
import { navFor } from "./nav-config";
import { BottomLinks, RailLinks } from "./nav-links";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function AppShell({ member, children }: { member: Member; children: React.ReactNode }) {
  const nav = navFor(member.role);
  return (
    <div className="min-h-dvh lg:pl-72">
      <a href="#main" className="sr-only z-50 rounded-lg bg-marigold px-4 py-2 font-bold text-forest focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>

      {/* Desktop: fixed left rail */}
      <aside className="on-forest fixed inset-y-0 left-0 hidden w-72 flex-col bg-forest px-4 py-6 lg:flex" aria-label="Main">
        <Link href={ROLE_HOME[member.role]} className="mb-2 rounded-xl px-2 py-1">
          <Wordmark />
        </Link>
        <p className="mb-6 px-2 text-xs font-bold tracking-[0.18em] text-white/70 uppercase">
          {member.role === "admin" ? "Admin" : "Internal training by Platypus Window Wash"}
        </p>
        <nav aria-label="Primary">
          <RailLinks items={nav.rail} />
        </nav>
        <div className="mt-auto flex items-center gap-3 border-t border-white/15 px-2 pt-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mint-soft font-bold text-forest" aria-hidden="true">
            {initials(member.display_name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-white">{member.display_name}</p>
            <p className="text-sm text-white/75">{ROLE_LABEL[member.role]}</p>
          </div>
          <form action="/auth/signout" method="post">
            <button type="submit" className="rounded-lg px-2 py-1.5 text-sm font-bold text-white/90 underline-offset-4 hover:underline">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile: compact top bar */}
      <header className="on-forest sticky top-0 z-30 flex items-center justify-between bg-forest px-4 py-3 lg:hidden">
        <Link href={ROLE_HOME[member.role]} className="rounded-lg">
          <Wordmark />
        </Link>
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mint-soft font-bold text-forest" aria-label={member.display_name}>
          {initials(member.display_name)}
        </span>
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pt-10 lg:pb-12">
        {children}
      </main>

      {/* Mobile: bottom navigation */}
      <nav aria-label="Primary" className="on-forest fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-forest pb-[env(safe-area-inset-bottom)] lg:hidden">
        <BottomLinks items={nav.bottom} />
      </nav>
    </div>
  );
}
