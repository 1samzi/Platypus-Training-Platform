import { requireMember } from "@/lib/auth";
import { AppShell } from "@/components/shell/app-shell";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const member = await requireMember();
  return <AppShell member={member}>{children}</AppShell>;
}
