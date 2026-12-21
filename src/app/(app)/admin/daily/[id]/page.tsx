import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { Notice } from "@/components/form-status";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { getDailyEntry } from "@/lib/daily.server";
import { DailyForm } from "../daily-form";
import { deleteDaily } from "../actions";

export const metadata: Metadata = { title: "Edit daily card" };

export default async function EditDaily({ params, searchParams }: PageProps<"/admin/daily/[id]">) {
  await requireRole("admin");
  const { id } = await params;
  const { created } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const entry = await getDailyEntry(id);
  if (!entry) notFound();
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/daily" className="text-sm font-bold text-forest underline underline-offset-4">← Daily cards</Link>
      <PageHeader title={entry.theme || "Daily card"} />
      {created === "1" && <Notice tone="success">Card created as {entry.status}.</Notice>}
      <DailyForm entry={entry} />
      {!entry.in_library && (
        <form action={deleteDaily.bind(null, entry.id)} className="flex justify-end">
          <ConfirmSubmit message="Delete this daily card? This cannot be undone.">Delete card</ConfirmSubmit>
        </form>
      )}
    </div>
  );
}
