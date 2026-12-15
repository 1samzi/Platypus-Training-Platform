"use client";
import { useActionState, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { addLesson, assignCourse, createCourse, publishVersion, saveSettings } from "./actions";

export function CreateCourseForm() {
  const [state, action] = useActionState(createCourse, null);
  return (
    <form action={action} className="card space-y-4" aria-labelledby="new-course">
      <h2 id="new-course" className="text-xl font-black text-forest">New course</h2>
      <div>
        <label htmlFor="course-title" className="field-label">Course title</label>
        <input id="course-title" name="title" required maxLength={120} className="field-input" placeholder="e.g. Body Language" />
      </div>
      <FormStatus state={state} />
      <SubmitButton pendingText="Creating…">Create course</SubmitButton>
    </form>
  );
}

export function SettingsForm(props: { versionId: string; courseId: string; title: string; description: string; passMark: number }) {
  const [state, action] = useActionState(saveSettings.bind(null, props.versionId, props.courseId), null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="settings-title" className="field-label">Title</label>
        <input id="settings-title" name="title" defaultValue={props.title} required maxLength={120} className="field-input" />
      </div>
      <div>
        <label htmlFor="settings-description" className="field-label">Description (optional)</label>
        <textarea id="settings-description" name="description" defaultValue={props.description} maxLength={2000} rows={3} className="field-input" />
      </div>
      <div>
        <label htmlFor="settings-pass" className="field-label">Quiz pass mark (%)</label>
        <input id="settings-pass" name="passMark" type="number" min={1} max={100} defaultValue={props.passMark} required className="field-input w-32" />
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-secondary" pendingText="Saving…">Save settings</SubmitButton>
    </form>
  );
}

export function AddLessonForm({ versionId, courseId }: { versionId: string; courseId: string }) {
  const [state, action] = useActionState(addLesson.bind(null, versionId, courseId), null);
  return (
    <form action={action} className="space-y-2">
      <label htmlFor="new-lesson" className="field-label">New lesson</label>
      <div className="flex gap-2">
        <input id="new-lesson" name="title" required maxLength={120} className="field-input" placeholder="Lesson title" />
        <SubmitButton className="btn-secondary shrink-0" pendingText="Adding…">Add</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function PublishPanel({ versionId, courseId, problems, number }: { versionId: string; courseId: string; problems: string[]; number: number }) {
  const [state, action] = useActionState(publishVersion.bind(null, versionId, courseId), null);
  return (
    <form action={action} className="space-y-3">
      {problems.length > 0 ? (
        <div className="rounded-xl bg-slate-soft p-4 text-slate-ink">
          <p className="font-bold">Before you can publish:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {problems.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-muted">
          Publishing version {number} freezes it. People already assigned stay on their version; new assignments get this one.
        </p>
      )}
      <FormStatus state={state} />
      <button type="submit" className="btn-primary" disabled={problems.length > 0}>
        Publish version {number}
      </button>
    </form>
  );
}

export type AssignableMember = { id: string; name: string; role: string; cohort: string | null; assigned: boolean };

export function AssignForm({ courseId, members }: { courseId: string; members: AssignableMember[] }) {
  const [state, action] = useActionState(assignCourse.bind(null, courseId), null);
  const [filter, setFilter] = useState("");
  const visible = members.filter((m) => `${m.name} ${m.role} ${m.cohort ?? ""}`.toLowerCase().includes(filter.toLowerCase()));
  if (members.length === 0) {
    return <p className="text-muted">No active sales reps or technicians yet. Invite people first.</p>;
  }
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="assign-filter" className="field-label">Find people</label>
        <input id="assign-filter" value={filter} onChange={(e) => setFilter(e.target.value)} className="field-input" placeholder="Name, role or cohort" />
      </div>
      <fieldset>
        <legend className="field-label">Assign to</legend>
        <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-white">
          {visible.map((m) => (
            <li key={m.id}>
              <label className={`flex min-h-12 items-center gap-3 px-3 py-2 ${m.assigned ? "text-muted" : "cursor-pointer"}`}>
                <input type="checkbox" name="memberIds" value={m.id} disabled={m.assigned} className="h-5 w-5 accent-forest" />
                <span className="flex-1 font-semibold">{m.name}</span>
                <span className="text-sm text-muted">{m.role}{m.cohort ? ` · ${m.cohort}` : ""}</span>
                {m.assigned && <span className="badge bg-mint-soft text-mint-ink">Assigned</span>}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <div>
        <label htmlFor="assign-due" className="field-label">Due date (optional, Calgary time)</label>
        <input id="assign-due" name="dueDate" type="date" className="field-input w-56" />
      </div>
      <FormStatus state={state} />
      <SubmitButton pendingText="Assigning…">Assign course</SubmitButton>
    </form>
  );
}
