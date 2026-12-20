// Shared (client-safe) types and helpers for XP, streaks, badges and the leaderboard.

export type BadgeCode =
  | "first_lesson" | "spotless" | "first_course" | "streak_3" | "signed_off"
  | "streak_7" | "ahead" | "xp_1000" | "field_ready";

export type Badge = { code: BadgeCode; name: string; description: string; earned_at: string | null };

export type Game = {
  xp: number;
  streak: number;
  best_streak: number;
  courses_cleared: number;
  courses_total: number;
  /** enrollment id → XP for finishing that course */
  course_xp: Record<string, number>;
  /** path enrollment id → bonus XP for finishing the whole path */
  path_xp: Record<string, number>;
  badges: Badge[];
};

export type LeaderRow = {
  rank: number;
  name: string;
  role: "sales" | "tech";
  xp: number;
  badges: number;
  streak: number;
  is_me: boolean;
  member_id: string | null;
};

export type Leaderboard = {
  cohort: { id: string; label: string } | null;
  cohorts: { id: string; label: string }[];
  rows: LeaderRow[];
};

export const formatXp = (n: number) => `${n.toLocaleString("en-CA")} XP`;

export const earnedBadges = (g: Game | null) => (g?.badges ?? []).filter((b) => b.earned_at);

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
