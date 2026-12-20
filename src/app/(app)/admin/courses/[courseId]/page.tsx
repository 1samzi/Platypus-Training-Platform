import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UuidSchema } from "@/lib/validation";
import { ROLE_LABEL, isRole } from "@/lib/roles";
import { progressOf, isOverdue } from "@/lib/progress";
import { formatDate, formatDateTime } from "@/lib/dates";
import { PageHeader, ProgressBar } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { Notice } from "@/components/form-status";
import type { QuestionInput } from "@/lib/course-schemas";
import { AddLessonForm, AssignForm, PublishPanel, SettingsForm, type AssignableMember } from "../course-forms";
import { LessonEditor } from "../lesson-editor";
import { XpForm } from "@/components/game/xp-form";
import { LessonFilesPanel } from "../lesson-files";
import { lessonFiles } from "@/lib/files.server";
import { deleteLesson, moveLesson, saveCourseXp, setArchived, startDraft } from "../actions";

export const metadata: Metadata = { title: "Course builder" };

type Version = { id: string; number: number; status: "draft" | "published" | "retired"; title: string; description: string; pass_mark: number; published_at: string | null };
type LessonRow = {
  id: string; title: string; position: number; minutes: number; objective: string; body: string; video_url: string | null;
  require_ack: boolean; practice_prompt: string; require_practice: boolean; required: boolean; updated_at: string;
  require_approval: boolean; rubric: { id: string; text: string }[];
  questions: { id: string; prompt: string; options: { id: string; text: string }[]; points: number; position: number }[];
};

const VIEWS = [
  { id: "build", label: "Build" },
  { id: "assign", label: "Assign" },
  { id: "progress", label: "Learner progress" },
] as const;

export default async function CourseBuilder({ params, searchParams }: PageProps<"/admin/courses/[courseId]">) {
  await requireRole("admin");
  const { courseId } = await params;
  const sp = await searchParams;
  if (!UuidSchema.safeParse(courseId).success) notFound();
  const view = VIEWS.find((v) => v.id === sp.view)?.id ?? "build";

  const supabase = await createClient();
  const { data: course } = await supabase
    .from("courses")
    .select("id, title, archived_at, xp, course_versions(id, number, status, title, description, pass_mark, published_at)")
    .eq("id", courseId)
    .maybeSingle<{ id: string; title: string; archived_at: string | null; xp: number | null; course_versions: Version[] }>();
  if (!course) notFound();

  const versions = [...course.course_versions].sort((a, b) => b.number - a.number);
  const draft = versions.find((v) => v.status === "draft") ?? null;
  const published = versions.find((v) => v.status === "published") ?? null;
  const working = draft ?? published ?? versions[0]!;
  const editable = working.status === "draft";

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-sm text-muted">
        <Link href="/admin/courses" className="font-bold text-forest underline-offset-4 hover:underline">Courses</Link> › {working.title}
      </nav>
      <PageHeader title={working.title}>
        <p className="flex flex-wrap gap-2 text-sm">
          {published ? <span className="badge bg-mint-soft text-mint-ink">Published v{published.number}</span> : <span className="badge bg-slate-soft text-slate-ink">Not published</span>}
          {draft && <span className="badge bg-pink-soft text-forest">Editing draft v{draft.number}</span>}
          {course.archived_at && <span className="badge bg-line text-muted">Archived</span>}
          <span className="text-muted">Pass mark {working.pass_mark}%</span>
        </p>
      </PageHeader>

      <nav aria-label="Course sections" className="mb-6 flex gap-2 overflow-x-auto">
        {VIEWS.map((v) => (
          <Link
            key={v.id}
            href={`/admin/courses/${course.id}${v.id === "build" ? "" : `?view=${v.id}`}`}
            aria-current={view === v.id ? "page" : undefined}
            className={`min-h-11 shrink-0 rounded-full px-4 py-2 font-bold ${view === v.id ? "bg-forest text-white" : "bg-white text-forest ring-1 ring-line"}`}
          >
            {v.label}
          </Link>
        ))}
      </nav>

      {view === "build" && (
        <BuildView courseId={course.id} working={working} editable={editable} hasDraft={!!draft} selected={typeof sp.lesson === "string" ? sp.lesson : undefined} archived={!!course.archived_at} xp={course.xp} />
      )}
      {typeof sp.imported === "string" && /^\d+$/.test(sp.imported) && (
        <div className="mb-4">
          <Notice tone="success">
            Imported {sp.imported} lesson{sp.imported === "1" ? "" : "s"} as a draft. Check each lesson, add any files, then publish.
          </Notice>
        </div>
      )}
      {view === "assign" && sp.published === "1" && published && (
        <div className="mb-4">
          <Notice tone="success">Published version {published.number}. New assignments get this version; people already assigned keep theirs.</Notice>
        </div>
      )}
      {view === "assign" && <AssignView courseId={course.id} published={published} archived={!!course.archived_at} />}
      {view === "progress" && <ProgressView courseId={course.id} />}
    </>
  );
}

async function BuildView({ courseId, working, editable, hasDraft, selected, archived, xp }: { courseId: string; working: Version; editable: boolean; hasDraft: boolean; selected?: string; archived: boolean; xp: number | null }) {
  const supabase = await createClient();
  const { data: autoXpData } = await supabase.rpc("course_auto_xp", { p_course: courseId });
  const autoXp = (autoXpData as number | null) ?? 50;
  const { data: lessons } = await supabase
    .from("lessons")
    .select("id, title, position, minutes, objective, body, video_url, require_ack, practice_prompt, require_practice, required, require_approval, rubric, updated_at, questions(id, prompt, options, points, position)")
    .eq("course_version_id", working.id)
    .order("position")
    .order("id")
    .returns<LessonRow[]>();
  const list = lessons ?? [];
  const current = list.find((l) => l.id === selected) ?? (editable ? list[0] : undefined);

  const files = current ? await lessonFiles(current.id) : [];
  let problems: string[] = [];
  let editorQuestions: QuestionInput[] = [];
  if (editable) {
    const [{ data: p }, keys] = await Promise.all([
      supabase.rpc("version_problems", { p_version_id: working.id }),
      current ? supabase.rpc("lesson_answer_keys", { p_lesson_id: current.id }) : Promise.resolve({ data: [] }),
    ]);
    problems = (p as string[] | null) ?? [];
    const keyMap = new Map(((keys.data ?? []) as { question_id: string; correct_option_id: string; explanation: string }[]).map((k) => [k.question_id, k]));
    editorQuestions = (current?.questions ?? [])
      .sort((a, b) => a.position - b.position)
      .map((q) => ({
        prompt: q.prompt,
        points: q.points,
        options: q.options,
        correct_option_id: keyMap.get(q.id)?.correct_option_id ?? q.options[0]?.id ?? "",
        explanation: keyMap.get(q.id)?.explanation ?? "",
      }));
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[20rem_minmax(0,1fr)]">
      <aside className="space-y-6">
        <section className="card space-y-3" aria-labelledby="outline">
          <h2 id="outline" className="text-xl font-black text-forest">Lessons</h2>
          {list.length === 0 && <p className="text-muted">No lessons yet.</p>}
          <ol className="space-y-1">
            {list.map((l, i) => (
              <li key={l.id} className={`rounded-xl ${current?.id === l.id ? "bg-pink-soft" : ""}`}>
                <div className="flex items-center gap-1 px-2 py-1">
                  <Link href={`/admin/courses/${courseId}?lesson=${l.id}`} aria-current={current?.id === l.id ? "true" : undefined} className="min-h-11 min-w-0 flex-1 py-2">
                    <span className="block truncate font-bold">{i + 1}. {l.title}</span>
                    <span className="text-xs text-muted">
                      {l.minutes} min · {l.questions.length} question{l.questions.length === 1 ? "" : "s"}{l.required ? "" : " · optional"}{l.require_approval ? " · sign-off" : ""}
                    </span>
                  </Link>
                  {editable && (
                    <>
                      <form action={moveLesson.bind(null, l.id, -1, courseId)}>
                        <button className="btn-secondary btn-sm px-2" disabled={i === 0} aria-label={`Move ${l.title} up`}>↑</button>
                      </form>
                      <form action={moveLesson.bind(null, l.id, 1, courseId)}>
                        <button className="btn-secondary btn-sm px-2" disabled={i === list.length - 1} aria-label={`Move ${l.title} down`}>↓</button>
                      </form>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {editable && <AddLessonForm versionId={working.id} courseId={courseId} />}
        </section>

        {editable ? (
          <>
            <section className="card space-y-3" aria-labelledby="publish">
              <h2 id="publish" className="text-xl font-black text-forest">Publish</h2>
              <PublishPanel versionId={working.id} courseId={courseId} problems={problems} number={working.number} />
            </section>
            <section className="card space-y-3" aria-labelledby="settings">
              <h2 id="settings" className="text-xl font-black text-forest">Course settings</h2>
              <SettingsForm key={working.id} versionId={working.id} courseId={courseId} title={working.title} description={working.description} passMark={working.pass_mark} />
            </section>
          </>
        ) : (
          <section className="card space-y-3" aria-labelledby="locked">
            <h2 id="locked" className="text-xl font-black text-forest">Version {working.number} is published</h2>
            <p className="text-sm text-muted">Published versions are locked so learners’ records stay accurate. Start a new draft to make changes.</p>
            {!hasDraft && (
              <form action={startDraft.bind(null, courseId)}>
                <button className="btn-primary">Edit as version {working.number + 1}</button>
              </form>
            )}
          </section>
        )}

        <section className="card space-y-3" aria-labelledby="xp-heading">
          <h2 id="xp-heading" className="text-xl font-black text-forest">XP reward</h2>
          <XpForm kind="course" action={saveCourseXp.bind(null, courseId)} current={xp} automatic={autoXp} />
        </section>

        <section className="card space-y-2" aria-labelledby="archive">
          <h2 id="archive" className="text-xl font-black text-forest">{archived ? "Archived" : "Archive"}</h2>
          <p className="text-sm text-muted">
            {archived ? "Hidden from new assignments. Existing learners keep access." : "Stops new assignments. Existing learners keep their progress and access."}
          </p>
          <form action={setArchived.bind(null, courseId, !archived)}>
            {archived ? (
              <button className="btn-secondary btn-sm">Restore course</button>
            ) : (
              <ConfirmSubmit className="btn-secondary btn-sm" message="Archive this course? No one new can be assigned until you restore it.">Archive course</ConfirmSubmit>
            )}
          </form>
        </section>
      </aside>

      <section className="card min-w-0 space-y-4" aria-labelledby="lesson-editor">
        {current ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="lesson-editor" className="text-2xl font-black text-forest">{editable ? "Edit lesson" : current.title}</h2>
              <div className="flex gap-2">
                <Link href={`/admin/courses/${courseId}/preview/${current.id}`} className="btn-secondary btn-sm">Preview as learner</Link>
                {editable && (
                  <form action={deleteLesson.bind(null, current.id, courseId)}>
                    <ConfirmSubmit message={`Delete “${current.title}” from this draft?`}>Delete lesson</ConfirmSubmit>
                  </form>
                )}
              </div>
            </div>
            {editable ? (
              <LessonEditor
                key={current.id}
                lessonId={current.id}
                updatedAt={current.updated_at}
                fields={{
                  title: current.title,
                  objective: current.objective,
                  minutes: current.minutes,
                  body: current.body,
                  video_url: current.video_url ?? "",
                  require_ack: current.require_ack,
                  practice_prompt: current.practice_prompt,
                  require_practice: current.require_practice,
                  required: current.required,
                  require_approval: current.require_approval,
                  rubric: current.rubric,
                }}
                questions={editorQuestions}
              />
            ) : (
              <p className="text-muted">Locked. Use Preview to see it as a learner, or start a new draft to edit.</p>
            )}
            <LessonFilesPanel
              key={`files-${current.id}`}
              lessonId={current.id}
              editable={editable}
              files={files.filter((f) => f.status === "ready").map((f) => ({ id: f.id, filename: f.filename, caption: f.caption, mime: f.mime, size: f.size_bytes }))}
            />
          </>
        ) : (
          <div className="py-10 text-center text-muted" id="lesson-editor">
            {list.length ? "Choose a lesson to preview it." : "Add your first lesson to start building."}
          </div>
        )}
      </section>
    </div>
  );
}

async function AssignView({ courseId, published, archived }: { courseId: string; published: Version | null; archived: boolean }) {
  if (!published || archived) {
    return (
      <p className="rounded-xl bg-slate-soft p-4 font-semibold text-slate-ink">
        {archived ? "This course is archived. Restore it on the Build tab before assigning." : "Publish the course before assigning it."}
      </p>
    );
  }
  const supabase = await createClient();
  const [{ data: members }, { data: enrolled }] = await Promise.all([
    supabase
      .from("memberships")
      .select("id, display_name, role, cohort_members(cohorts(label))")
      .eq("active", true)
      .in("role", ["sales", "tech"])
      .order("display_name")
      .returns<{ id: string; display_name: string; role: string; cohort_members: { cohorts: { label: string } | null }[] }[]>(),
    supabase.from("enrollments").select("membership_id").eq("course_id", courseId),
  ]);
  const assigned = new Set((enrolled ?? []).map((e) => e.membership_id));
  const options: AssignableMember[] = (members ?? []).map((m) => ({
    id: m.id,
    name: m.display_name,
    role: isRole(m.role) ? ROLE_LABEL[m.role] : m.role,
    cohort: m.cohort_members[0]?.cohorts?.label ?? null,
    assigned: assigned.has(m.id),
  }));
  return (
    <section className="card max-w-2xl space-y-3" aria-labelledby="assign-heading">
      <h2 id="assign-heading" className="text-2xl font-black text-forest">Assign version {published.number}</h2>
      <AssignForm courseId={courseId} members={options} />
    </section>
  );
}

type EnrollmentRow = {
  id: string; assigned_at: string; due_at: string | null; completed_at: string | null;
  memberships: { display_name: string; role: string } | null;
  course_versions: { number: number } | null;
  requirements: {
    id: string; position: number; required: boolean; completed_at: string | null; last_opened_at: string | null;
    lessons: { title: string } | null;
    attempts: { id: string; score_points: number; max_points: number; passed: boolean; submitted_at: string }[];
  }[];
};

async function ProgressView({ courseId }: { courseId: string }) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("enrollments")
    .select("id, assigned_at, due_at, completed_at, memberships(display_name, role), course_versions(number), requirements(id, position, required, completed_at, last_opened_at, lessons(title), attempts(id, score_points, max_points, passed, submitted_at))")
    .eq("course_id", courseId)
    .order("assigned_at")
    .returns<EnrollmentRow[]>();
  if (error) return <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">We could not load progress. Refresh to retry.</p>;
  if (!data?.length) return <p className="rounded-xl bg-slate-soft p-4 font-semibold text-slate-ink">No one is assigned yet.</p>;
  return (
    <div className="space-y-4">
      {data.map((e) => {
        const p = progressOf([e]);
        const overdue = isOverdue(e.due_at, e.completed_at);
        const reqs = [...e.requirements].sort((a, b) => a.position - b.position);
        return (
          <details key={e.id} className="card">
            <summary className="cursor-pointer list-none space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-lg font-black text-forest">{e.memberships?.display_name}</span>
                <span className="flex flex-wrap gap-2 text-sm">
                  {e.completed_at ? (
                    <span className="badge bg-mint-soft text-mint-ink">Complete {formatDate(e.completed_at)}</span>
                  ) : overdue ? (
                    <span className="badge bg-terracotta-soft text-terracotta-ink">Overdue</span>
                  ) : e.due_at ? (
                    <span className="badge bg-slate-soft text-slate-ink">Due {formatDate(e.due_at)}</span>
                  ) : null}
                  <span className="text-muted">v{e.course_versions?.number} · {p.completed}/{p.total} · {p.percent ?? 0}%</span>
                </span>
              </div>
              <ProgressBar value={p.percent ?? 0} label={`${e.memberships?.display_name} progress`} />
            </summary>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    <th scope="col" className="py-2 pr-4">Lesson</th>
                    <th scope="col" className="py-2 pr-4">Status</th>
                    <th scope="col" className="py-2">Quiz attempts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {reqs.map((r) => (
                    <tr key={r.id} className="align-top">
                      <td className="py-2 pr-4 font-semibold">{r.lessons?.title}{!r.required && <span className="font-normal text-muted"> (optional)</span>}</td>
                      <td className="py-2 pr-4">
                        {r.completed_at ? `Complete ${formatDate(r.completed_at)}` : r.last_opened_at ? "In progress" : "Not started"}
                      </td>
                      <td className="py-2">
                        {r.attempts.length === 0
                          ? "—"
                          : [...r.attempts]
                              .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))
                              .map((a, i) => (
                                <span key={a.id} className="block">
                                  #{i + 1}: {a.score_points}/{a.max_points}{" "}
                                  <span className={a.passed ? "font-bold text-mint-ink" : "text-terracotta-ink"}>{a.passed ? "passed" : "not passed"}</span>{" "}
                                  <span className="text-muted">{formatDateTime(a.submitted_at)}</span>
                                </span>
                              ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        );
      })}
    </div>
  );
}
