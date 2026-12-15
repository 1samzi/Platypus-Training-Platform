import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { ArrivalNotices, PageHeader, firstName } from "@/components/ui";
import { LearnerProgressCard } from "@/components/learner-home";

export const metadata: Metadata = { title: "Home" };

export default async function SalesHome({ searchParams }: PageProps<"/sales">) {
  const member = await requireRole("sales");
  const { entrance, welcome } = await searchParams;
  return (
    <>
      <ArrivalNotices entrance={entrance} welcome={welcome} role={member.role} />
      <PageHeader eyebrow="Sales rep training" title={`Welcome, ${firstName(member.display_name)}.`} />
      <LearnerProgressCard member={member} />
    </>
  );
}
