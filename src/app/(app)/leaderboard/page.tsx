import type { Metadata } from "next";
import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { getLeaderboard } from "@/lib/game.server";
import { UuidSchema } from "@/lib/validation";
import { EmptyState, PageHeader } from "@/components/ui";
import { LeaderboardList } from "@/components/game/leaderboard";

export const metadata: Metadata = { title: "Leaderboard" };

export default async function LeaderboardPage({ searchParams }: PageProps<"/leaderboard">) {
  const member = await requireMember();
  const { cohort } = await searchParams;
  const id = typeof cohort === "string" && UuidSchema.safeParse(cohort).success ? cohort : null;
  const board = await getLeaderboard(id);
  const admin = member.role === "admin";

  return (
    <>
      <PageHeader eyebrow="Cohorts" title="Leaderboard">
        <p className="max-w-prose text-lg text-muted">
          {admin
            ? "XP and badges by cohort. Learners only see the cohorts they belong to."
            : "How your cohort is doing. XP comes from finishing courses and paths; badges from milestones along the way."}
        </p>
      </PageHeader>

      {board && board.cohorts.length > 1 && (
        <nav aria-label="Cohorts" className="mb-5 flex flex-wrap gap-2">
          {board.cohorts.map((c) => {
            const active = c.id === board.cohort?.id;
            return (
              <Link
                key={c.id}
                href={`/leaderboard?cohort=${c.id}`}
                aria-current={active ? "page" : undefined}
                className={`chip ${active ? "bg-forest text-white" : "bg-white text-forest ring-1 ring-forest/15 hover:bg-ivory"}`}
              >
                {c.label}
              </Link>
            );
          })}
        </nav>
      )}

      {!board?.cohort ? (
        <EmptyState title="No cohort yet">
          {admin ? "Put people in a cohort when you invite them to see a leaderboard here." : "When your admin adds you to a cohort, your team’s leaderboard appears here."}
        </EmptyState>
      ) : board.rows.length === 0 ? (
        <EmptyState title="Nobody here yet">No active learners are in {board.cohort.label}.</EmptyState>
      ) : (
        <section className="card" aria-labelledby="board-title">
          <h2 id="board-title" className="mb-4 text-2xl font-black text-forest">{board.cohort.label}</h2>
          <LeaderboardList rows={board.rows} linkMembers={admin} />
          <p className="mt-4 text-sm text-muted">Ranked by XP, then badges. Shows name, role, XP, badges and streak only.</p>
        </section>
      )}
    </>
  );
}
