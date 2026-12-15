import type { Metadata } from "next";
import { requireLearner } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Training" };

export default async function Training() {
  await requireLearner();
  return (
    <>
      <PageHeader eyebrow="Training" title="Your training" />
      <EmptyState title="No training assigned">
        Assigned paths, courses and lessons will be listed here with durations, due dates and any locks explained.
      </EmptyState>
    </>
  );
}
