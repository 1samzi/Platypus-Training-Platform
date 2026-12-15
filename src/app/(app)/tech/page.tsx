import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { ArrivalNotices, EmptyState, PageHeader, firstName } from "@/components/ui";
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
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <LearnerProgressCard member={member} />
        </div>
        <section aria-labelledby="signoffs" className="card space-y-4">
          <h2 id="signoffs" className="text-2xl font-black text-forest">Field checklist and sign-offs</h2>
          <EmptyState title="Nothing to sign off yet">
            Practical skills appear here once training is assigned. Each one shows whether it is submitted or
            approved.
          </EmptyState>
        </section>
      </div>
    </>
  );
}
