import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { ArrivalNotices, EmptyState, PageHeader, firstName } from "@/components/ui";

export const metadata: Metadata = { title: "Home" };

export default async function SalesHome({ searchParams }: PageProps<"/sales">) {
  const member = await requireRole("sales");
  const { entrance, welcome } = await searchParams;
  return (
    <>
      <ArrivalNotices entrance={entrance} welcome={welcome} role={member.role} />
      <PageHeader eyebrow="Sales rep training" title={`Welcome, ${firstName(member.display_name)}.`} />
      <section aria-labelledby="next-step" className="card space-y-4">
        <h2 id="next-step" className="text-2xl font-black text-forest">Your next step</h2>
        {/* Training data arrives with course assignments (Milestone 2). Zero assignments is a real state. */}
        <EmptyState title="No training assigned">
          Your admin will assign your onboarding path. When they do, your next lesson, due date and progress
          will appear here with a Start onboarding button.
        </EmptyState>
      </section>
    </>
  );
}
