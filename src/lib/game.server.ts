import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Game, Leaderboard } from "@/lib/game";

/** The signed-in learner's XP, streak and badges (computed in the database from real records). */
export const getMyGame = cache(async (): Promise<Game | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_gamification");
  return error || !data ? null : (data as Game);
});

/** Admin view of one person's XP and badges. */
export async function getMemberGame(memberId: string): Promise<Game | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("member_gamification", { p_member: memberId });
  return error || !data ? null : (data as Game);
}

/** Cohort leaderboard: learners get their own cohorts only; admins any cohort. */
export async function getLeaderboard(cohortId?: string | null): Promise<Leaderboard | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cohort_leaderboard", { p_cohort: cohortId ?? null });
  return error || !data ? null : (data as Leaderboard);
}
