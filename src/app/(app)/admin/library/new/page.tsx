import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { getLibrary } from "@/lib/library.server";
import { ResourceForm } from "../library-forms";

export const metadata: Metadata = { title: "New library item" };

export default async function NewResource() {
  await requireRole("admin");
  const { shelves } = await getLibrary({ publishedOnly: false });
  return (
    <div className="max-w-3xl">
      <Link href="/admin/library" className="text-sm font-bold text-forest underline underline-offset-4">← Library</Link>
      <PageHeader title="New library item" />
      <ResourceForm resource={null} shelves={shelves} />
    </div>
  );
}
