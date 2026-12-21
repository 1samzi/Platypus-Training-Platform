import type { Role } from "@/lib/roles";

export type NavIcon = "home" | "training" | "library" | "progress" | "settings" | "people" | "more" | "bell" | "sun" | "path" | "trophy" | "door" | "window" | "lock";
export type NavItem = { href: string; label: string; icon: NavIcon; /** Starts a new group in the side menu. */ divider?: boolean };

// Leaderboard added in M6 at the owner's request (RC-3); badges live on Progress.
export function navFor(role: Role): { rail: NavItem[]; bottom: NavItem[] } {
  if (role === "admin") {
    const rail: NavItem[] = [
      { href: "/admin", label: "Dashboard", icon: "home" },
      { href: "/admin/people", label: "People", icon: "people" },
      { href: "/admin/reviews", label: "Reviews", icon: "progress" },
      { href: "/admin/paths", label: "Paths", icon: "path", divider: true },
      { href: "/admin/courses", label: "Courses", icon: "training" },
      { href: "/admin/library", label: "Library", icon: "library" },
      { href: "/admin/daily", label: "Daily cards", icon: "sun" },
      { href: "/leaderboard", label: "Leaderboard", icon: "trophy", divider: true },
      { href: "/settings", label: "Settings", icon: "settings" },
    ];
    return {
      rail,
      bottom: [rail[0], rail[1], rail[2], rail[4], { href: "/more", label: "More", icon: "more" }],
    };
  }
  const home = role === "sales" ? "/sales" : "/tech";
  const core: NavItem[] = [
    { href: home, label: "Home", icon: "home" },
    { href: "/training", label: "Training", icon: "training" },
    { href: "/library", label: "Library", icon: "library" },
    { href: "/progress", label: "Progress", icon: "progress" },
  ];
  return {
    rail: [...core, { href: "/leaderboard", label: "Leaderboard", icon: "trophy", divider: true }, { href: "/settings", label: "Settings", icon: "settings" }],
    bottom: [...core, { href: "/more", label: "More", icon: "more" }],
  };
}
