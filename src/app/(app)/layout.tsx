import { requireMember } from "@/lib/auth";
import { AppShell } from "@/components/shell/app-shell";
import { syncNotifications } from "@/lib/notifications.server";
import { getMyGame } from "@/lib/game.server";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const member = await requireMember();
  // Learners: bring reminders up to date on each visit (each is created once).
  const unread = member.role === "admin" ? 0 : await syncNotifications();
  const game = member.role === "admin" ? null : await getMyGame();
  return (
    <AppShell member={member} unread={unread} game={game ? { xp: game.xp, streak: game.streak } : null}>
      {children}
    </AppShell>
  );
}
