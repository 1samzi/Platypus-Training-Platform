import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { ArrivalNotices, PageHeader, firstName } from "@/components/ui";
import { LearnerProgressCard } from "@/components/learner-home";

export const metadata: Metadata = { title: "Home" };

export default async function TechHome({ searchParams }: PageProps<"/tech">) {
  const member = await requireRole("tech");
  const { entrance, welcome } = await searchParams;
  return (
    <>
      <ArrivalNotices entrance={entrance} welcome={welcome} role={member.role} />
      <PageHeader eyebrow="Technician onboarding" title={`Welcome, ${firstName(member.display_name)}.`}>
        <p className="text-lg text-muted">Complete your onboarding, build core skills and get signed off by a supervisor.</p>
      </PageHeader>
      <LearnerProgressCard member={member} />
    </>
  );
}
