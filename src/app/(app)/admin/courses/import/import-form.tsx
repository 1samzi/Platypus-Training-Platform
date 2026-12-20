"use client";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { importCourse } from "./actions";

export function ImportForm() {
  const [state, action] = useActionState(importCourse, null);
  return (
    <form action={action} className="card space-y-4" aria-labelledby="upload-heading">
      <h2 id="upload-heading" className="text-xl font-black text-forest">2. Upload it</h2>
      <div>
        <label htmlFor="course-file" className="field-label">Filled-in template (.docx, up to 4 MB)</label>
        <input
          id="course-file"
          name="file"
          type="file"
          required
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="field-input file:mr-3 file:rounded-full file:border-0 file:bg-pink-soft file:px-4 file:py-2 file:font-bold file:text-forest"
        />
      </div>
      {state && (
        <div role="alert" className="rounded-xl bg-terracotta-soft p-4 text-terracotta-ink" data-testid="import-problems">
          <p className="font-bold">{state.message}</p>
          {state.problems && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {state.problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
        </div>
      )}
      <SubmitButton pendingText="Importing…">Import as a draft course</SubmitButton>
      <p className="text-sm text-muted">Nothing is saved unless the whole file is valid. Learners see nothing until you publish.</p>
    </form>
  );
}
