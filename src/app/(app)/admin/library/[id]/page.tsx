import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { Notice } from "@/components/form-status";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { getLibrary, getResource } from "@/lib/library.server";
import { ResourceForm } from "../library-forms";
import { deleteResource } from "../actions";

export const metadata: Metadata = { title: "Edit library item" };

export default async function EditResource({ params, searchParams }: PageProps<"/admin/library/[id]">) {
  await requireRole("admin");
  const { id } = await params;
  const { created } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [resource, { shelves }] = await Promise.all([getResource(id), getLibrary({ publishedOnly: false })]);
  if (!resource) notFound();
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/library" className="text-sm font-bold text-forest underline underline-offset-4">← Library</Link>
      <PageHeader title={resource.title} />
      {created === "1" && <Notice tone="success">Item created as {resource.status}.</Notice>}
      <ResourceForm resource={resource} shelves={shelves} />
      <form action={deleteResource.bind(null, resource.id)} className="flex justify-end">
        <ConfirmSubmit message={`Delete “${resource.title}”? Learners who saved it will lose it. This cannot be undone.`}>Delete item</ConfirmSubmit>
      </form>
    </div>
  );
}
