"use client";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { FormStatus } from "@/components/form-status";

type State = { ok: boolean; message: string } | null;

/** XP reward for finishing a course or a path. Blank = automatic. Not tied to versions. */
export function XpForm({
  action,
  current,
  automatic,
  kind,
}: {
  action: (prev: State, fd: FormData) => Promise<State>;
  current: number | null;
  automatic: number;
  kind: "course" | "path";
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3">
      <div>
        <label htmlFor={`${kind}-xp`} className="field-label">XP for finishing this {kind}</label>
        <input
          id={`${kind}-xp`}
          name="xp"
          type="number"
          min={0}
          max={5000}
          step={10}
          defaultValue={current ?? ""}
          placeholder={String(automatic)}
          aria-describedby={`${kind}-xp-help`}
          className="field-input w-36"
        />
        <p id={`${kind}-xp-help`} className="mt-1 text-sm text-muted">
          Leave blank for automatic ({automatic} XP{kind === "course" ? ": 10 per lesson minute" : ""}). Changes apply to everyone, including people who already finished.
        </p>
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-secondary" pendingText="Saving…">Save XP</SubmitButton>
    </form>
  );
}
