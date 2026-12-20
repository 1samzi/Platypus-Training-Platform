"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LessonPayloadSchema, type LessonFields, type QuestionInput } from "@/lib/course-schemas";
import { saveLesson } from "./actions";

const newId = () => crypto.randomUUID().slice(0, 8);

function blankQuestion(): QuestionInput {
  const a = newId();
  return { prompt: "", points: 1, options: [{ id: a, text: "" }, { id: newId(), text: "" }], correct_option_id: a, explanation: "" };
}

type Status = { kind: "idle" | "dirty" | "saving" | "saved" } | { kind: "error"; message: string; stale?: boolean };

export function LessonEditor(props: { lessonId: string; updatedAt: string; fields: LessonFields; questions: QuestionInput[] }) {
  const router = useRouter();
  const [fields, setFields] = useState(props.fields);
  const [questions, setQuestions] = useState(props.questions);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const version = useRef(props.updatedAt);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ fields, questions });
  const inFlight = useRef(false);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (timer.current || inFlight.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function save() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const payload = latest.current;
    const check = LessonPayloadSchema.safeParse(payload);
    if (!check.success) {
      setStatus({ kind: "error", message: `Not saved yet: ${check.error.issues[0]?.message ?? "check the lesson."}` });
      return;
    }
    if (inFlight.current) {
      schedule(500);
      return;
    }
    inFlight.current = true;
    setStatus({ kind: "saving" });
    const res = await saveLesson(props.lessonId, check.data, version.current);
    inFlight.current = false;
    if (res.ok) {
      version.current = res.updatedAt;
      // Something changed while saving: save again.
      if (latest.current !== payload) schedule(300);
      else {
        setStatus({ kind: "saved" });
        // Re-check the publish list and outline (titles, minutes) now that the lesson is saved.
        router.refresh();
      }
    } else {
      setStatus({ kind: "error", message: res.message, stale: res.stale });
    }
  }

  function schedule(ms = 1200) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, ms);
  }

  function change(next: { fields?: LessonFields; questions?: QuestionInput[] }) {
    if (status.kind === "error" && status.stale) return;
    const merged = { fields: next.fields ?? latest.current.fields, questions: next.questions ?? latest.current.questions };
    latest.current = merged;
    if (next.fields) setFields(next.fields);
    if (next.questions) setQuestions(next.questions);
    setStatus({ kind: "dirty" });
    schedule();
  }

  const setField = <K extends keyof LessonFields>(k: K, v: LessonFields[K]) => change({ fields: { ...latest.current.fields, [k]: v } });
  const setQuestion = (i: number, q: QuestionInput) => change({ questions: latest.current.questions.map((x, j) => (j === i ? q : x)) });

  const statusText =
    status.kind === "saving" ? "Saving…" : status.kind === "saved" ? "All changes saved" : status.kind === "dirty" ? "Unsaved changes" : status.kind === "error" ? status.message : "Saved";

  return (
    <div className="space-y-6">
      <div
        aria-live="polite"
        className={`sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${
          status.kind === "error" ? "bg-terracotta-soft text-terracotta-ink" : "bg-white text-muted shadow-sm"
        }`}
        data-testid="save-status"
      >
        <span>{statusText}</span>
        {status.kind === "error" && status.stale ? (
          <button type="button" className="btn-secondary btn-sm" onClick={() => window.location.reload()}>Reload</button>
        ) : (
          <button type="button" className="btn-secondary btn-sm" onClick={save} disabled={status.kind === "saving"}>Save now</button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <div>
          <label htmlFor="l-title" className="field-label">Lesson title</label>
          <input id="l-title" value={fields.title} maxLength={120} onChange={(e) => setField("title", e.target.value)} className="field-input" />
        </div>
        <div>
          <label htmlFor="l-minutes" className="field-label">Minutes</label>
          <input id="l-minutes" type="number" min={1} max={240} value={fields.minutes} onChange={(e) => setField("minutes", Number(e.target.value))} className="field-input" />
        </div>
      </div>
      <div>
        <label htmlFor="l-objective" className="field-label">Goal (one sentence)</label>
        <input id="l-objective" value={fields.objective} maxLength={500} onChange={(e) => setField("objective", e.target.value)} className="field-input" />
      </div>
      <div>
        <label htmlFor="l-video" className="field-label">Video link (YouTube or Vimeo, optional)</label>
        <input id="l-video" type="url" inputMode="url" value={fields.video_url} onChange={(e) => setField("video_url", e.target.value)} className="field-input" placeholder="https://youtu.be/…" />
      </div>
      <div>
        <label htmlFor="l-body" className="field-label">Reading</label>
        <p id="l-body-help" className="mb-1 text-sm text-muted">Plain text. Blank line between paragraphs, “## ” for a heading, “- ” for bullets.</p>
        <textarea id="l-body" aria-describedby="l-body-help" value={fields.body} maxLength={50000} rows={10} onChange={(e) => setField("body", e.target.value)} className="field-input font-mono text-sm" />
      </div>
      <div>
        <label htmlFor="l-practice" className="field-label">Practice prompt (optional)</label>
        <textarea id="l-practice" value={fields.practice_prompt} maxLength={2000} rows={3} onChange={(e) => setField("practice_prompt", e.target.value)} className="field-input" />
      </div>

      <fieldset className="space-y-2">
        <legend className="field-label">Completion rules</legend>
        {(
          [
            ["required", "Required lesson (counts toward progress)"],
            ["require_ack", "Learner confirms they read it"],
            ["require_practice", "Learner records the practice"],
            ["require_approval", "Admin signs off submitted evidence (practical)"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={fields[k]} onChange={(e) => setField(k, e.target.checked)} className="h-5 w-5 accent-forest" />
            <span>{label}</span>
          </label>
        ))}
        <p className="text-sm text-muted">If the lesson has quiz questions, passing the quiz is also required.</p>
      </fieldset>

      {fields.require_approval && (
        <fieldset className="space-y-2 rounded-2xl border border-line bg-white p-4">
          <legend className="px-1 font-bold text-forest">Sign-off checklist</legend>
          <p className="text-sm text-muted">The reviewer must tick every item to approve. Leave empty for a simple approve.</p>
          {fields.rubric.map((item, i) => (
            <div key={item.id} className="flex items-center gap-2">
              <label htmlFor={`rubric-${i}`} className="sr-only">Checklist item {i + 1}</label>
              <input
                id={`rubric-${i}`}
                value={item.text}
                maxLength={300}
                onChange={(e) => setField("rubric", latest.current.fields.rubric.map((x) => (x.id === item.id ? { ...x, text: e.target.value } : x)))}
                className="field-input"
                placeholder={`Checklist item ${i + 1}`}
              />
              <button type="button" className="btn-secondary btn-sm shrink-0" aria-label={`Remove checklist item ${i + 1}`} onClick={() => setField("rubric", latest.current.fields.rubric.filter((x) => x.id !== item.id))}>
                ✕
              </button>
            </div>
          ))}
          {fields.rubric.length < 20 && (
            <button type="button" className="text-sm font-bold text-forest underline underline-offset-4" onClick={() => setField("rubric", [...latest.current.fields.rubric, { id: newId(), text: "" }])}>
              Add checklist item
            </button>
          )}
        </fieldset>
      )}

      <section aria-labelledby="quiz-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 id="quiz-heading" className="text-xl font-black text-forest">Quiz ({questions.length})</h3>
          <button type="button" className="btn-secondary btn-sm" onClick={() => change({ questions: [...latest.current.questions, blankQuestion()] })} disabled={questions.length >= 20}>
            Add question
          </button>
        </div>
        {questions.length === 0 && <p className="text-muted">No quiz. Add questions to require a quiz pass.</p>}
        {questions.map((q, i) => (
          <fieldset key={i} className="space-y-3 rounded-2xl border border-line bg-white p-4">
            <legend className="px-1 font-bold text-forest">Question {i + 1}</legend>
            <div>
              <label htmlFor={`q${i}-prompt`} className="field-label">Question</label>
              <textarea id={`q${i}-prompt`} value={q.prompt} rows={2} maxLength={1000} onChange={(e) => setQuestion(i, { ...q, prompt: e.target.value })} className="field-input" />
            </div>
            <div className="space-y-2" role="radiogroup" aria-label={`Correct answer for question ${i + 1}`}>
              <p className="text-sm text-muted">Options. Select the correct one. Learners never see which it is until they pass.</p>
              {q.options.map((o, j) => (
                <div key={o.id} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`q${i}-correct`}
                    checked={q.correct_option_id === o.id}
                    onChange={() => setQuestion(i, { ...q, correct_option_id: o.id })}
                    aria-label={`Option ${j + 1} is correct`}
                    className="h-5 w-5 shrink-0 accent-forest"
                  />
                  <label htmlFor={`q${i}-o${j}`} className="sr-only">Option {j + 1}</label>
                  <input
                    id={`q${i}-o${j}`}
                    value={o.text}
                    maxLength={300}
                    onChange={(e) => setQuestion(i, { ...q, options: q.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) })}
                    className="field-input"
                    placeholder={`Option ${j + 1}`}
                  />
                  <button
                    type="button"
                    className="btn-secondary btn-sm shrink-0"
                    aria-label={`Remove option ${j + 1}`}
                    disabled={q.options.length <= 2}
                    onClick={() => {
                      const options = q.options.filter((x) => x.id !== o.id);
                      setQuestion(i, { ...q, options, correct_option_id: q.correct_option_id === o.id ? options[0]!.id : q.correct_option_id });
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
              {q.options.length < 6 && (
                <button type="button" className="text-sm font-bold text-forest underline underline-offset-4" onClick={() => setQuestion(i, { ...q, options: [...q.options, { id: newId(), text: "" }] })}>
                  Add option
                </button>
              )}
            </div>
            <div>
              <label htmlFor={`q${i}-explain`} className="field-label">Explanation (shown after passing)</label>
              <textarea id={`q${i}-explain`} value={q.explanation} rows={2} maxLength={2000} onChange={(e) => setQuestion(i, { ...q, explanation: e.target.value })} className="field-input" />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary btn-sm" disabled={i === 0} onClick={() => {
                const next = [...latest.current.questions];
                [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
                change({ questions: next });
              }}>Move up</button>
              <button type="button" className="btn-danger btn-sm" onClick={() => change({ questions: latest.current.questions.filter((_, j) => j !== i) })}>
                Delete question
              </button>
            </div>
          </fieldset>
        ))}
      </section>
    </div>
  );
}
