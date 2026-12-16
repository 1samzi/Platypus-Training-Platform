import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader } from "@/components/ui";
import { CreatePathForm } from "./path-forms";

export const metadata: Metadata = { title: "Paths" };

type Row = {
  id: string;
  title: string;
  archived_at: string | null;
  path_versions: { number: number; status: string; grants_clearance: boolean; path_items: { id: string }[] }[];
  path_enrollments: { completed_at: string | null }[];
};

export default async function Paths() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("paths")
    .select("id, title, archived_at, path_versions(number, status, grants_clearance, path_items(id)), path_enrollments(completed_at)")
    .order("archived_at", { nullsFirst: true })
    .order("title")
    .returns<Row[]>();

  return (
    <>
      <PageHeader eyebrow="Admin" title="Paths">
        <p className="max-w-prose text-muted">
          A path is an ordered list of courses with prerequisites, for example “Sales onboarding”. Assign it by role, cohort
          or person. Finishing every required course in a clearing path marks the person field ready.
        </p>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label="All paths" className="space-y-3">
          {error && <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">We could not load paths. Refresh to retry.</p>}
          {!error && !data?.length && <EmptyState title="No paths yet">Create a path, then add published courses to it.</EmptyState>}
          {data?.map((p) => {
            const published = p.path_versions.find((v) => v.status === "published");
            const draft = p.path_versions.find((v) => v.status === "draft");
            const current = published ?? draft;
            return (
              <Link key={p.id} href={`/admin/paths/${p.id}`} className="card flex flex-wrap items-center justify-between gap-3 hover:border-forest">
                <span>
                  <span className="block text-xl font-black text-forest">{p.title}</span>
                  <span className="mt-1 flex flex-wrap gap-2 text-sm">
                    {p.archived_at ? (
                      <span className="badge bg-line text-muted">Archived</span>
                    ) : published ? (
                      <span className="badge bg-mint-soft text-mint-ink">Published v{published.number}</span>
                    ) : (
                      <span className="badge bg-slate-soft text-slate-ink">Not published</span>
                    )}
                    {draft && published && <span className="badge bg-marigold-soft text-forest">Draft v{draft.number}</span>}
                    <span className="text-muted">{current?.path_items.length ?? 0} courses{current?.grants_clearance ? " · clears for field work" : ""}</span>
                  </span>
                </span>
                <span className="text-sm text-muted">
                  {p.path_enrollments.length} assigned · {p.path_enrollments.filter((e) => e.completed_at).length} complete
                </span>
              </Link>
            );
          })}
        </section>
        <CreatePathForm />
      </div>
    </>
  );
}
