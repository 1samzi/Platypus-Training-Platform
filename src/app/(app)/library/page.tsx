import type { Metadata } from "next";
import { requireLearner } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Library" };

export default async function Library() {
  await requireLearner();
  return (
    <>
      <PageHeader eyebrow="Library" title="Library" />
      <EmptyState title="The library is empty">
        Books, demonstrations, scripts and field guides your admin publishes will appear here, with search and
        saved items.
      </EmptyState>
    </>
  );
}
