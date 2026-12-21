import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { hasQuoteLibrary } from "@/lib/daily.server";
import { DailyForm } from "../daily-form";

export const metadata: Metadata = { title: "New daily card" };

export default async function NewDaily() {
  await requireRole("admin");
  const library = await hasQuoteLibrary();
  return (
    <div className="max-w-3xl">
      <Link href="/admin/daily" className="text-sm font-bold text-forest underline underline-offset-4">← Daily cards</Link>
      <PageHeader title="New daily card" />
      <DailyForm entry={null} datedOnly={library} />
    </div>
  );
}
