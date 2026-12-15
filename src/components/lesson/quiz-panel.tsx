"use client";
import { useState } from "react";
import { submitQuiz, type QuizResult } from "@/app/(app)/lesson/actions";
import { formatDateTime } from "@/lib/dates";

export type QuizQuestion = { id: string; prompt: string; options: { id: string; text: string }[]; points: number };
export type AttemptSummary = { id: string; score_points: number; max_points: number; passed: boolean; submitted_at: string };

type Done = Extract<QuizResult, { ok: true }>;

export function QuizPanel(props: {
  preview: boolean;
  requirementId: string | null;
  questions: QuizQuestion[];
  passMark: number;
  attempts: AttemptSummary[];
  passed: boolean;
  onResult: (r: { passed: boolean; completed: boolean }) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [result, setResult] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(props.attempts);

  const allAnswered = props.questions.every((q) => answers[q.id]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (props.preview || !props.requirementId || !allAnswered) return;
    setBusy(true);
    setError(null);
    // The same request key is reused if this submission is retried after a network error,
    // so a double submit can never count twice.
    const res = await submitQuiz(props.requirementId, answers, requestKey);
    setBusy(false);
    if (!res.ok) return setError(res.message);
    setResult(res);
    if (!history.some((h) => h.id === res.attemptId)) {
      setHistory((h) => [{ id: res.attemptId, score_points: res.score, max_points: res.max, passed: res.passed, submitted_at: new Date().toISOString() }, ...h]);
    }
    props.onResult({ passed: res.passed, completed: res.completed });
  }

  function retry() {
    setResult(null);
    setAnswers({});
    setRequestKey(crypto.randomUUID());
  }

  const byQuestion = new Map(result?.results.map((r) => [r.question_id, r]));

  return (
    <div className="space-y-6">
      <p className="text-muted">
        {props.questions.length} question{props.questions.length === 1 ? "" : "s"} · pass mark {props.passMark}% · retries allowed
        {props.passed && !result && <strong className="ml-2 text-mint-ink">You have passed this quiz.</strong>}
      </p>

      {result && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 font-semibold ${result.passed ? "bg-mint-soft text-mint-ink" : "bg-terracotta-soft text-terracotta-ink"}`}
        >
          {result.score} of {result.max} correct ({Math.floor((result.score / result.max) * 100)}%) —{" "}
          {result.passed ? "Passed." : `Not passed yet. You need ${props.passMark}%. Review the lesson, then try again.`}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-6">
        {props.questions.map((q, i) => {
          const r = byQuestion.get(q.id);
          return (
            <fieldset key={q.id} className="space-y-2" disabled={!!result || busy}>
              <legend className="mb-2 font-bold">
                {i + 1}. {q.prompt}
              </legend>
              {q.options.map((o) => (
                <label key={o.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-2 ${answers[q.id] === o.id ? "border-forest bg-mint-soft/50" : "border-line bg-white"}`}>
                  <input
                    type="radio"
                    name={q.id}
                    value={o.id}
                    checked={answers[q.id] === o.id}
                    onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))}
                    className="h-5 w-5 accent-forest"
                  />
                  <span>{o.text}</span>
                </label>
              ))}
              {r && (
                <p className={`text-sm font-bold ${r.correct ? "text-mint-ink" : "text-terracotta-ink"}`}>
                  {r.correct ? "Correct." : "Not correct."} {r.explanation}
                </p>
              )}
            </fieldset>
          );
        })}
        {error && <p role="alert" className="rounded-xl bg-terracotta-soft px-4 py-3 font-semibold text-terracotta-ink">{error}</p>}
        {result ? (
          !result.passed && <button type="button" className="btn-secondary" onClick={retry}>Try again</button>
        ) : (
          <button type="submit" className="btn-primary" disabled={props.preview || busy || !allAnswered}>
            {props.preview ? "Submitting is off in preview" : busy ? "Checking…" : allAnswered ? "Submit answers" : "Answer every question"}
          </button>
        )}
      </form>

      {history.length > 0 && (
        <div>
          <h3 className="mb-2 font-bold text-forest">Your attempts</h3>
          <ul className="space-y-1 text-sm">
            {history.map((a, i) => (
              <li key={a.id} className="flex flex-wrap gap-2">
                <span>Attempt {history.length - i}</span>
                <span>· {a.score_points}/{a.max_points}</span>
                <span className={a.passed ? "font-bold text-mint-ink" : "text-terracotta-ink"}>· {a.passed ? "Passed" : "Not passed"}</span>
                <span className="text-muted">· {formatDateTime(a.submitted_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
