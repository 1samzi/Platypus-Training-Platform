import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader } from "@/components/ui";
import { CreateCourseForm } from "./course-forms";

export const metadata: Metadata = { title: "Courses" };

type Row = {
  id: string;
  title: string;
  archived_at: string | null;
  course_versions: { number: number; status: "draft" | "published" | "retired" }[];
  enrollments: { completed_at: string | null }[];
};

export default async function Courses() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select("id, title, archived_at, course_versions(number, status), enrollments(completed_at)")
    .order("archived_at", { nullsFirst: true })
    .order("title")
    .returns<Row[]>();

  return (
    <>
      <PageHeader eyebrow="Admin" title="Courses">
        <p className="max-w-prose text-muted">
          Build your own curriculum: courses hold ordered lessons with reading, video, practice and quizzes. Publish a
          version, then assign it.
        </p>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="course-list" className="space-y-3">
          <h2 id="course-list" className="sr-only">All courses</h2>
          {error && <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">We could not load courses. Refresh to retry.</p>}
          {!error && !data?.length && (
            <EmptyState title="No courses yet">Create your first course to start building lessons.</EmptyState>
          )}
          {data?.map((c) => {
            const published = c.course_versions.find((v) => v.status === "published");
            const draft = c.course_versions.find((v) => v.status === "draft");
            const done = c.enrollments.filter((e) => e.completed_at).length;
            return (
              <Link key={c.id} href={`/admin/courses/${c.id}`} className="card flex flex-wrap items-center justify-between gap-3 hover:border-forest">
                <span>
                  <span className="block text-xl font-black text-forest">{c.title}</span>
                  <span className="mt-1 flex flex-wrap gap-2 text-sm">
                    {c.archived_at ? (
                      <span className="badge bg-line text-muted">Archived</span>
                    ) : published ? (
                      <span className="badge bg-mint-soft text-mint-ink">Published v{published.number}</span>
                    ) : (
                      <span className="badge bg-slate-soft text-slate-ink">Not published</span>
                    )}
                    {draft && published && <span className="badge bg-pink-soft text-forest">Draft v{draft.number}</span>}
                  </span>
                </span>
                <span className="text-sm text-muted">
                  {c.enrollments.length} assigned · {done} complete
                </span>
              </Link>
            );
          })}
        </section>
        <div className="space-y-4">
          <CreateCourseForm />
          <div className="card space-y-2">
            <h2 className="text-lg font-black text-forest">Have it in Word?</h2>
            <p className="text-sm text-muted">Write a whole course in our Word template and upload it as a draft.</p>
            <Link href="/admin/courses/import" className="btn-secondary">Import from Word</Link>
          </div>
        </div>
      </div>
    </>
  );
}
