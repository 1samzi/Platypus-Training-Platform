import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import a course" };

export default async function ImportCoursePage() {
  await requireRole("admin");
  return (
    <>
      <PageHeader eyebrow="Courses" title="Import from Word">
        <p className="max-w-prose text-lg text-muted">
          Write a whole course in Word, with the same fields as the course builder, then upload it to create a draft course.
        </p>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="template-heading" className="card space-y-4">
          <h2 id="template-heading" className="text-xl font-black text-forest">1. Fill in the template</h2>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>One course per file: a Course table, then a table for each lesson.</li>
            <li>Copy a Lesson or Question table to add more. Questions go right after their lesson.</li>
            <li>Keep the pink labels; type only in the white column.</li>
            <li>XP is optional: leave it blank for automatic (10 per lesson minute).</li>
            <li>Word headings and bullet lists carry over into the reading.</li>
            <li>Add PDFs and pictures in the course builder after importing.</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <a href="/admin/courses/import/template" className="btn-primary" download>Download template with example</a>
            <a href="/admin/courses/import/template?kind=blank" className="btn-secondary" download>Blank template</a>
          </div>
          <div className="rounded-2xl bg-ivory p-4">
            <h3 className="font-extrabold text-forest">Have documents already? Let an AI draft it</h3>
            <p className="mt-1 text-sm text-muted">
              Give an AI assistant your SOPs or notes, the blank template and these instructions. It fills in the
              template for you to check and upload. Use only an AI tool your company approves for confidential material.
            </p>
            <a href="/admin/courses/import/ai-guide" className="btn-secondary btn-sm mt-3" download>Instructions for AI assistants</a>
          </div>
        </section>
        <ImportForm />
      </div>
      <p className="mt-6"><Link href="/admin/courses" className="font-bold text-forest underline underline-offset-4">← Back to courses</Link></p>
    </>
  );
}
