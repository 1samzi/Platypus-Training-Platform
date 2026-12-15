import type { Role } from "@/lib/roles";

// Photo slots: the brief asks for role-specific photography that admins can replace.
// Until photos are supplied, each entrance uses a tinted panel.
export const ENTRANCES: { role: Role; title: string; blurb: string; emoji: string; panel: string }[] = [
  {
    role: "sales",
    title: "Sales reps",
    blurb: "Door-to-door training, scripts and practice.",
    emoji: "🚪",
    panel: "bg-gradient-to-br from-marigold-soft to-mint-soft",
  },
  {
    role: "tech",
    title: "Technicians",
    blurb: "Crew onboarding, equipment and field sign-offs.",
    emoji: "🪟",
    panel: "bg-gradient-to-br from-mint-soft to-slate-soft",
  },
  {
    role: "admin",
    title: "Admins",
    blurb: "People, courses, reviews and reports.",
    emoji: "🗂️",
    panel: "bg-gradient-to-br from-slate-soft to-marigold-soft",
  },
];
