import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/dates";
import { RichText } from "@/components/lesson/rich-text";
import { EmptyState, PageHeader } from "@/components/ui";
import { ReviewForm } from "./review-form";
import { FileList } from "@/components/files/file-list";

export const metadata: Metadata = { title: "Reviews" };

type Ev = {
  id: string;
  revision: number;
  body: string;
  status: "pending" | "approved" | "changes_requested";
  submitted_at: string;
  requirement_id: string;
  memberships: { id: string; display_name: string } | null;
  requirements: {
    lessons: { title: string; practice_prompt: string; rubric: { id: string; text: string }[] } | null;
    enrollments: { course_versions: { title: string } | null } | null;
  } | null;
  reviews: { decision: string; comments: string; reviewed_at: string }[];
  files: { id: string; filename: string; caption: string; mime: string; size_bytes: number; status: string }[];
};

const SELECT =
  "id, revision, body, status, submitted_at, requirement_id, memberships(id, display_name), requirements(lessons(title, practice_prompt, rubric), enrollments(course_versions(title))), reviews(decision, comments, reviewed_at), files(id, filename, caption, mime, size_bytes, status)";

export default async function Reviews({ searchParams }: PageProps<"/admin/reviews">) {
  await requireRole("admin");
  const sp = await searchParams;
  const done = sp.view === "done";
  const supabase = await createClient();
  const query = supabase.from("evidence").select(SELECT);
  const { data, error } = await (done
    ? query.neq("status", "pending").order("submitted_at", { ascending: false }).limit(50)
    : query.eq("status", "pending").order("submitted_at")
  ).returns<Ev[]>();

  // Earlier revisions for context.
  const reqIds = [...new Set((data ?? []).map((e) => e.requirement_id))];
  const { data: history } = reqIds.length
    ? await supabase
        .from("evidence")
        .select("id, requirement_id, revision, body, reviews(decision, comments)")
        .in("requirement_id", reqIds)
        .order("revision")
        .returns<{ id: string; requirement_id: string; revision: number; body: string; reviews: { decision: string; comments: string }[] }[]>()
    : { data: [] };

  return (
    <>
      <PageHeader eyebrow="Admin" title="Reviews">
        <p className="max-w-prose text-muted">Practical sign-offs waiting for you. Approve only when every checklist item is met; otherwise ask for a revision with clear feedback.</p>
      </PageHeader>
      <nav aria-label="Review lists" className="mb-6 flex gap-2">
        {[["", "Waiting"], ["done", "Recently reviewed"]].map(([v, label]) => (
          <Link key={v} href={v ? `/admin/reviews?view=${v}` : "/admin/reviews"} aria-current={(v === "done") === done ? "page" : undefined}
            className={`min-h-11 rounded-full px-4 py-2 font-bold ${(v === "done") === done ? "bg-forest text-white" : "bg-white text-forest ring-1 ring-line"}`}>
            {label}
          </Link>
        ))}
      </nav>
      {error && <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">We could not load reviews. Refresh to retry.</p>}
      {!error && !data?.length && (
        <EmptyState title={done ? "Nothing reviewed yet" : "Nothing waiting"}>
          {done ? "Decisions you make will be listed here." : "When someone submits a practical for sign-off it will appear here."}
        </EmptyState>
      )}
      <div className="space-y-6">
        {data?.map((ev) => {
          const lesson = ev.requirements?.lessons;
          const earlier = (history ?? []).filter((h) => h.requirement_id === ev.requirement_id && h.revision < ev.revision);
          return (
            <article key={ev.id} className="card grid gap-6 lg:grid-cols-2" aria-label={`${ev.memberships?.display_name}: ${lesson?.title}`}>
              <div className="space-y-3">
                <p className="text-sm text-muted">{ev.requirements?.enrollments?.course_versions?.title}</p>
                <h2 className="text-2xl font-black text-forest">{lesson?.title}</h2>
                <p className="text-sm">
                  <Link href={`/admin/people/${ev.memberships?.id}`} className="font-bold text-forest underline underline-offset-4">{ev.memberships?.display_name}</Link>
                  {" · "}revision {ev.revision} · {formatDateTime(ev.submitted_at)}
                </p>
                {lesson?.practice_prompt && (
                  <p className="rounded-xl bg-ivory p-3 text-sm"><strong>Task: </strong>{lesson.practice_prompt}</p>
                )}
                <div className="rounded-xl border border-line bg-white p-4">
                  <p className="mb-2 text-sm font-bold text-muted">Their evidence</p>
                  <RichText text={ev.body} />
                  {ev.files.some((f) => f.status === "ready") && (
                    <div className="mt-3">
                      <p className="mb-2 text-sm font-bold text-muted">Photos</p>
                      <FileList compact files={ev.files.filter((f) => f.status === "ready").map((f) => ({ id: f.id, filename: f.filename, caption: f.caption, mime: f.mime, size: f.size_bytes }))} />
                    </div>
                  )}
                </div>
                {earlier.length > 0 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-bold text-forest">Earlier revisions ({earlier.length})</summary>
                    <ul className="mt-2 space-y-2">
                      {earlier.map((h) => (
                        <li key={h.id} className="rounded-xl bg-ivory p-3">
                          <p className="font-semibold">Revision {h.revision}</p>
                          <p className="whitespace-pre-wrap">{h.body}</p>
                          {h.reviews[0] && <p className="mt-1 text-terracotta-ink">Feedback: {h.reviews[0].comments || "—"}</p>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
              <div>
                {ev.status === "pending" ? (
                  <ReviewForm evidenceId={ev.id} rubric={lesson?.rubric ?? []} />
                ) : (
                  <div className="space-y-2">
                    <span className={`badge ${ev.status === "approved" ? "bg-mint-soft text-mint-ink" : "bg-terracotta-soft text-terracotta-ink"}`}>
                      {ev.status === "approved" ? "Approved" : "Revision requested"}
                    </span>
                    {ev.reviews[0]?.comments && <p>{ev.reviews[0].comments}</p>}
                    <p className="text-sm text-muted">{formatDateTime(ev.reviews[0]?.reviewed_at)}</p>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
