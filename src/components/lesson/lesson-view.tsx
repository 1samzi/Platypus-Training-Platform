"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RichText } from "./rich-text";
import { VideoEmbed } from "./video-embed";
import { QuizPanel, type QuizQuestion, type AttemptSummary } from "./quiz-panel";
import { NotesPanel } from "./notes-panel";
import { EvidencePanel, type EvidenceItem } from "./evidence-panel";
import { FileList, type ListedFile } from "@/components/files/file-list";
import { StatusDot, type LessonState } from "@/components/lesson-status";
import { markProgress, openLesson } from "@/app/(app)/lesson/actions";

export type LessonData = {
  id: string;
  lineage_id: string;
  title: string;
  objective: string;
  minutes: number;
  body: string;
  video_url: string | null;
  require_ack: boolean;
  practice_prompt: string;
  require_practice: boolean;
  required: boolean;
  require_approval: boolean;
  rubric: { id: string; text: string }[];
};

export type PlaylistItem = { href: string | null; title: string; minutes: number; state: LessonState; current: boolean };

type Tab = "overview" | "materials" | "practice" | "quiz";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "materials", label: "Materials" },
  { id: "practice", label: "Practice" },
  { id: "quiz", label: "Quiz" },
];

export function LessonView(props: {
  mode: "learner" | "preview";
  requirementId: string | null;
  courseTitle: string;
  backHref: string;
  lesson: LessonData;
  questions: QuizQuestion[];
  passMark: number;
  playlist: PlaylistItem[];
  nextHref: string | null;
  initial: { acknowledged: boolean; practiceDone: boolean; quizPassed: boolean; approved: boolean; completed: boolean };
  attempts: AttemptSummary[];
  evidence: EvidenceItem[];
  note: string;
  files?: ListedFile[];
  draftPhotos?: ListedFile[];
  resumeAt?: number;
}) {
  const { mode, requirementId, lesson, questions } = props;
  const preview = mode === "preview";
  const [tab, setTab] = useState<Tab>("overview");
  const [state, setState] = useState(props.initial);
  const [evidenceStatus, setEvidenceStatus] = useState(props.evidence[0]?.status);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ overview: null, materials: null, practice: null, quiz: null });
  const opened = useRef(false);

  useEffect(() => {
    if (!preview && requirementId && !opened.current) {
      opened.current = true;
      void openLesson(requirementId);
    }
  }, [preview, requirementId]);

  const hasQuiz = questions.length > 0;
  const hasPractice = lesson.practice_prompt.trim().length > 0;
  const files = props.files ?? [];

  async function record(input: { acknowledge?: boolean; practiceDone?: boolean }) {
    if (preview || !requirementId) return;
    setBusy(true);
    setError(null);
    const res = await markProgress(requirementId, input);
    setBusy(false);
    if (!res.ok) return setError(res.message);
    setState((s) => ({ ...s, acknowledged: res.acknowledged, practiceDone: res.practiceDone, completed: res.completed }));
  }

  function selectTab(t: Tab) {
    setTab(t);
    tabRefs.current[t]?.focus();
  }

  function onTabKey(e: React.KeyboardEvent, i: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]!;
    selectTab(next.id);
  }

  // The single next action (spec: "then one next action").
  type NextAction = "next" | "back" | "ack" | "practice" | "quiz" | "signoff" | "waiting" | null;
  let action: NextAction = null;
  if (state.completed) action = props.nextHref ? "next" : "back";
  else if (lesson.require_ack && !state.acknowledged) action = "ack";
  else if (lesson.require_practice && !state.practiceDone) action = "practice";
  else if (hasQuiz && !state.quizPassed) action = "quiz";
  else if (lesson.require_approval && !state.approved) action = evidenceStatus === "pending" ? "waiting" : "signoff";

  const steps = [
    lesson.require_ack && { label: "Read the lesson", done: state.acknowledged },
    lesson.require_practice && { label: "Complete the practice", done: state.practiceDone },
    hasQuiz && { label: `Pass the quiz (${props.passMark}%)`, done: state.quizPassed },
    lesson.require_approval && { label: "Get sign-off from your admin", done: state.approved },
  ].filter(Boolean) as { label: string; done: boolean }[];

  return (
    <div className="space-y-6">
      {preview && (
        <p role="status" className="rounded-xl bg-slate-soft px-4 py-3 font-semibold text-slate-ink">
          Preview as learner. Nothing you do here is saved or graded.
        </p>
      )}
      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <Link href={props.backHref} className="font-bold text-forest underline-offset-4 hover:underline">
          {preview ? "Course builder" : "Training"}
        </Link>{" "}
        › <span>{props.courseTitle}</span>
      </nav>
      <header className="space-y-2">
        <h1 className="text-3xl leading-tight font-black text-forest sm:text-5xl">{lesson.title}</h1>
        <p className="flex flex-wrap gap-3 text-muted">
          <span>{lesson.minutes} min</span>
          <span>{lesson.required ? "Required" : "Optional"}</span>
          {state.completed && <span className="badge bg-mint-soft text-mint-ink">Complete</span>}
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          {lesson.video_url ? (
            <VideoEmbed url={lesson.video_url} title={lesson.title} requirementId={preview ? null : requirementId} resumeAt={props.resumeAt} />
          ) : lesson.body.trim() || !files.length ? (
            <article className="card" aria-label="Reading">
              <RichText text={lesson.body} />
            </article>
          ) : (
            <section className="card space-y-3" aria-labelledby="lesson-files-main">
              <h2 id="lesson-files-main" className="text-xl font-black text-forest">Lesson material</h2>
              <FileList files={files} />
            </section>
          )}

          <div className="card p-0 sm:p-0">
            <div role="tablist" aria-label="Lesson sections" className="flex overflow-x-auto border-b border-line">
              {TABS.map((t, i) => (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[t.id] = el;
                  }}
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  onKeyDown={(e) => onTabKey(e, i)}
                  className={`min-h-12 shrink-0 px-5 font-bold ${tab === t.id ? "border-b-4 border-pink text-forest" : "text-muted"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="space-y-4 p-5 sm:p-6">
              {tab === "overview" && (
                <>
                  {lesson.objective && (
                    <p className="text-lg">
                      <strong className="text-forest">Goal: </strong>
                      {lesson.objective}
                    </p>
                  )}
                  {lesson.video_url && lesson.body.trim() && <RichText text={lesson.body} />}
                  {steps.length > 0 && (
                    <div>
                      <h2 className="mb-2 font-bold text-forest">To complete this lesson</h2>
                      <ul className="space-y-2">
                        {steps.map((s) => (
                          <li key={s.label} className="flex items-center gap-3">
                            <StatusDot state={s.done ? "complete" : "not-started"} />
                            <span className={s.done ? "text-muted line-through" : ""}>{s.label}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
              {tab === "materials" && (
                <div className="space-y-3">
                  <FileList files={files} empty="No files for this lesson." />
                </div>
              )}
              {tab === "practice" && (
                <div className="space-y-4">
                  {hasPractice ? (
                    <>
                      <RichText text={lesson.practice_prompt} />
                      {lesson.require_practice ? (
                        state.practiceDone ? (
                          <p className="font-bold text-mint-ink">Practice recorded.</p>
                        ) : (
                          <button type="button" className="btn-primary" disabled={busy || preview} onClick={() => record({ practiceDone: true })}>
                            I completed this practice
                          </button>
                        )
                      ) : (
                        !lesson.require_approval && <p className="text-sm text-muted">Optional practice. Nothing to record.</p>
                      )}
                    </>
                  ) : (
                    !lesson.require_approval && <p className="text-muted">No practice for this lesson.</p>
                  )}
                  {lesson.require_approval && (
                    <EvidencePanel
                      preview={preview}
                      requirementId={requirementId}
                      rubric={lesson.rubric}
                      approved={state.approved}
                      history={props.evidence}
                      draftPhotos={props.draftPhotos ?? []}
                      onSubmitted={() => setEvidenceStatus("pending")}
                      ready={
                        (!lesson.require_ack || state.acknowledged) &&
                        (!lesson.require_practice || state.practiceDone) &&
                        (!hasQuiz || state.quizPassed)
                      }
                    />
                  )}
                </div>
              )}
              {tab === "quiz" && (
                hasQuiz ? (
                  <QuizPanel
                    preview={preview}
                    requirementId={requirementId}
                    questions={questions}
                    passMark={props.passMark}
                    attempts={props.attempts}
                    passed={state.quizPassed}
                    onResult={(r) => setState((s) => ({ ...s, quizPassed: s.quizPassed || r.passed, completed: s.completed || r.completed }))}
                  />
                ) : (
                  <p className="text-muted">No quiz for this lesson.</p>
                )
              )}
            </div>
          </div>

          <div className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" aria-live="polite">
            <p className="font-bold text-forest">
              {state.completed ? "Lesson complete." : "Next step"}
            </p>
            {action === "next" && props.nextHref && <Link href={props.nextHref} className="btn-primary">Next lesson</Link>}
            {action === "back" && <Link href={props.backHref} className="btn-primary">Back to training</Link>}
            {action === "ack" && (
              <button type="button" className="btn-primary" disabled={busy || preview} onClick={() => record({ acknowledge: true })}>
                {busy ? "Saving…" : "I’ve read this lesson"}
              </button>
            )}
            {action === "practice" && <button type="button" className="btn-primary" onClick={() => selectTab("practice")}>Go to practice</button>}
            {action === "quiz" && <button type="button" className="btn-primary" onClick={() => selectTab("quiz")}>Take the quiz</button>}
            {action === "signoff" && <button type="button" className="btn-primary" onClick={() => selectTab("practice")}>Go to sign-off</button>}
            {action === "waiting" && <span className="badge bg-slate-soft text-slate-ink">Submitted · waiting for review</span>}
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-terracotta-soft px-4 py-3 font-semibold text-terracotta-ink">{error}</p>
          )}

          {!preview && <NotesPanel lineageId={lesson.lineage_id} initial={props.note} />}
        </div>

        <aside aria-label="Lesson playlist" className="card h-fit lg:sticky lg:top-6">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-xl font-black text-forest">Lesson playlist</h2>
            <span className="text-sm text-muted">
              {props.playlist.filter((p) => p.state === "complete").length} of {props.playlist.length} complete
            </span>
          </div>
          <ol className="space-y-1">
            {props.playlist.map((p, i) => {
              const inner = (
                <>
                  <StatusDot state={p.state} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{i + 1}. {p.title}</span>
                  </span>
                  <span className="text-sm text-muted">{p.minutes}m</span>
                </>
              );
              const cls = `flex min-h-12 items-center gap-3 rounded-xl px-2 ${p.current ? "bg-pink-soft" : "hover:bg-ivory"}`;
              return (
                <li key={i}>
                  {p.href ? (
                    <Link href={p.href} aria-current={p.current ? "page" : undefined} className={cls}>{inner}</Link>
                  ) : (
                    <span className={cls}>{inner}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </aside>
      </div>
    </div>
  );
}
