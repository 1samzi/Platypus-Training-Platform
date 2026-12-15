import type { Metadata } from "next";
import { requireLearner } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Progress" };

export default async function Progress() {
  await requireLearner();
  return (
    <>
      <PageHeader eyebrow="Progress" title="Your progress" />
      <EmptyState title="No training assigned">
        Completed requirements, quiz attempts, feedback and what remains before field clearance will show here.
      </EmptyState>
    </>
  );
}
