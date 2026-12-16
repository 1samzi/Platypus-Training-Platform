"use client";
import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { reviewEvidence } from "./actions";

export function ReviewForm({ evidenceId, rubric }: { evidenceId: string; rubric: { id: string; text: string }[] }) {
  const [state, action, pending] = useActionState(reviewEvidence.bind(null, evidenceId), null);
  if (state?.ok) return <FormStatus state={state} />;
  return (
    <form action={action} className="space-y-4">
      {rubric.length > 0 && (
        <fieldset>
          <legend className="field-label">Checklist</legend>
          <ul className="space-y-1">
            {rubric.map((r) => (
              <li key={r.id}>
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" name="checks" value={r.id} className="h-5 w-5 accent-forest" />
                  <span>{r.text}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <div>
        <label htmlFor={`comments-${evidenceId}`} className="field-label">Feedback (required to request a revision)</label>
        <textarea id={`comments-${evidenceId}`} name="comments" rows={3} maxLength={5000} className="field-input" />
      </div>
      <FormStatus state={state} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="decision" value="approved" className="btn-primary" disabled={pending}>Approve</button>
        <button type="submit" name="decision" value="changes_requested" className="btn-secondary" disabled={pending}>Request revision</button>
      </div>
    </form>
  );
}
