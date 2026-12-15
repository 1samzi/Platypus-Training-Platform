export type LessonState = "complete" | "in-progress" | "not-started";

export function lessonState(r: { completed_at: string | null; last_opened_at: string | null; acknowledged_at?: string | null; quiz_passed_at?: string | null }): LessonState {
  if (r.completed_at) return "complete";
  if (r.last_opened_at || r.acknowledged_at || r.quiz_passed_at) return "in-progress";
  return "not-started";
}

const LABEL: Record<LessonState, string> = {
  complete: "Complete",
  "in-progress": "In progress",
  "not-started": "Not started",
};

export function StatusDot({ state }: { state: LessonState }) {
  if (state === "complete") {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-mint text-white" aria-label={LABEL[state]} role="img">
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="m5 10.5 3.2 3L15 7" /></svg>
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={LABEL[state]}
      className={`h-7 w-7 shrink-0 rounded-full border-[3px] ${state === "in-progress" ? "border-marigold" : "border-line"}`}
    />
  );
}
