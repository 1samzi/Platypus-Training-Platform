import type { Role } from "@/lib/roles";
import type { NavIcon } from "@/components/shell/nav-config";

// Photo slots: the brief asks for role-specific photography that admins can replace.
// Until photos are supplied, each entrance shows an icon on a tinted panel.
export const ENTRANCES: { role: Role; title: string; blurb: string; icon: NavIcon; tile: string; panel: string }[] = [
  {
    role: "sales",
    title: "Sales reps",
    blurb: "Door-to-door training, scripts and practice.",
    icon: "door",
    tile: "bg-pink",
    panel: "bg-pink-soft",
  },
  {
    role: "tech",
    title: "Technicians",
    blurb: "Crew onboarding, equipment and field sign-offs.",
    icon: "window",
    tile: "bg-forest",
    panel: "bg-mint-soft",
  },
  {
    role: "admin",
    title: "Admins",
    blurb: "People, courses, reviews and reports.",
    icon: "people",
    tile: "bg-slate-ink",
    panel: "bg-slate-soft",
  },
];
