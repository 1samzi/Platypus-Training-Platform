import type { Badge, BadgeCode } from "@/lib/game";
import { formatDate } from "@/lib/dates";

/** Window-washing themed marks for each badge (24px grid, stroked). */
const ICON: Record<BadgeCode, React.ReactNode> = {
  // Squeegee
  first_lesson: <path d="M12 3.5v8M4.5 11.5h15M6 11.5v3.5h12v-3.5M9 18.5h6" />,
  // Four-point sparkle
  spotless: (
    <>
      <path d="M12 3.5 13.8 10.2 20.5 12 13.8 13.8 12 20.5 10.2 13.8 3.5 12 10.2 10.2Z" />
      <path d="M18.5 4v3M17 5.5h3" />
    </>
  ),
  // Clean window
  first_course: (
    <>
      <rect x="4.5" y="3.5" width="15" height="17" rx="1.5" />
      <path d="M12 3.5v17M4.5 12h15M7 7.5l2-2M14.5 15l2-2" />
    </>
  ),
  // Flame
  streak_3: <path d="M12 3.5c2.8 3.4 5.5 5.6 5.5 9.5a5.5 5.5 0 0 1-11 0c0-2.6 1.6-3.9 2.6-5.7.9 1.6 2 1.9 2.8 1.1.4-1.7.1-3.1.1-4.9Z" />,
  // Clipboard with tick
  signed_off: (
    <>
      <path d="M9 4.5h6v2.5H9zM7.5 5.5H6v15h12v-15h-1.5" />
      <path d="m9 13.5 2.2 2.2 4-4.2" />
    </>
  ),
  // Water drop with shine
  streak_7: (
    <>
      <path d="M12 3.5c3.6 4.4 5.5 7.4 5.5 10.3a5.5 5.5 0 0 1-11 0c0-2.9 1.9-5.9 5.5-10.3Z" />
      <path d="M9.6 14.6a2.6 2.6 0 0 0 2.2 2.4" />
    </>
  ),
  // Clock
  ahead: (
    <>
      <circle cx="12" cy="12.5" r="7.5" />
      <path d="M12 8.5v4.2l2.8 1.8M9.5 2.8h5" />
    </>
  ),
  // High-rise
  xp_1000: <path d="M7 20.5v-15l5-2 5 2v15M4 20.5h16M10 8h.01M14 8h.01M10 11.5h.01M14 11.5h.01M10 15h.01M14 15h.01" />,
  // Ladder
  field_ready: <path d="M8 3.5v17M16 3.5v17M8 7.5h8M8 12h8M8 16.5h8" />,
};

const TONE: Record<BadgeCode, string> = {
  first_lesson: "from-pink to-[#e84f7e]",
  spotless: "from-[#3aa76d] to-mint",
  first_course: "from-forest to-forest-600",
  streak_3: "from-[#e8892f] to-gold",
  signed_off: "from-pink to-[#e84f7e]",
  streak_7: "from-[#2b8fb3] to-[#5cc3d9]",
  ahead: "from-forest to-forest-600",
  xp_1000: "from-[#e8892f] to-gold",
  field_ready: "from-[#3aa76d] to-mint",
};

export function BadgeMedal({ badge, size = "md" }: { badge: Pick<Badge, "code" | "earned_at">; size?: "sm" | "md" | "lg" }) {
  const earned = Boolean(badge.earned_at);
  const box = size === "lg" ? "h-20 w-20" : size === "sm" ? "h-11 w-11" : "h-16 w-16";
  const icon = size === "lg" ? "h-9 w-9" : size === "sm" ? "h-5 w-5" : "h-7 w-7";
  return (
    <span
      aria-hidden="true"
      className={`relative flex ${box} shrink-0 items-center justify-center rounded-full ${
        earned
          ? `bg-linear-to-br ${TONE[badge.code]} text-white shadow-[0_6px_16px_-6px_rgba(9,61,50,0.45)] ring-4 ring-white`
          : "bg-line/70 text-muted/60 ring-4 ring-white"
      }`}
    >
      <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        {ICON[badge.code]}
      </svg>
      {!earned && (
        <span className="absolute -right-0.5 -bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-muted shadow">
          <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="7" width="9" height="6.5" rx="1.2" /><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" /></svg>
        </span>
      )}
    </span>
  );
}

/** Full badge collection: earned first in colour, the rest greyed with how to earn them. */
export function BadgeGrid({ badges }: { badges: Badge[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3" data-testid="badge-grid">
      {badges.map((b) => (
        <li
          key={b.code}
          className={`flex items-center gap-3 rounded-2xl p-3 ${b.earned_at ? "bg-ivory" : "bg-white ring-1 ring-line"}`}
          data-testid={`badge-${b.code}`}
          data-earned={b.earned_at ? "true" : "false"}
        >
          <BadgeMedal badge={b} size="sm" />
          <span className="min-w-0">
            <span className={`block font-extrabold leading-tight ${b.earned_at ? "text-forest" : "text-muted"}`}>{b.name}</span>
            <span className="block text-xs text-muted">
              {b.earned_at ? `Earned ${formatDate(b.earned_at)}` : b.description}
            </span>
            <span className="sr-only">{b.earned_at ? "Earned." : "Not earned yet."}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
