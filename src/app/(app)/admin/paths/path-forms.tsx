"use client";
import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { addPathItem, assignPath, createPath, publishPath, savePathSettings, setPathItem } from "./actions";
import type { AssignableMember } from "../courses/course-forms";

export function CreatePathForm() {
  const [state, action] = useActionState(createPath, null);
  return (
    <form action={action} className="card space-y-4" aria-labelledby="new-path">
      <h2 id="new-path" className="text-xl font-black text-forest">New path</h2>
      <div>
        <label htmlFor="path-title" className="field-label">Path title</label>
        <input id="path-title" name="title" required maxLength={120} className="field-input" placeholder="e.g. Sales onboarding" />
      </div>
      <FormStatus state={state} />
      <SubmitButton pendingText="Creating…">Create path</SubmitButton>
    </form>
  );
}

export function AddItemForm({ versionId, pathId, courses }: { versionId: string; pathId: string; courses: { id: string; title: string; published: boolean }[] }) {
  const [state, action] = useActionState(addPathItem.bind(null, versionId, pathId), null);
  if (!courses.length) return <p className="text-sm text-muted">Every course is already in this path, or none exist yet.</p>;
  return (
    <form action={action} className="space-y-2">
      <label htmlFor="add-course" className="field-label">Add a course</label>
      <div className="flex gap-2">
        <select id="add-course" name="courseId" className="field-input" required defaultValue="">
          <option value="" disabled>Choose a course…</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.title}{c.published ? "" : " (not published yet)"}</option>
          ))}
        </select>
        <SubmitButton className="btn-secondary shrink-0" pendingText="Adding…">Add</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function ItemRulesForm(props: {
  itemId: string;
  pathId: string;
  required: boolean;
  requires: string[];
  others: { id: string; title: string }[];
}) {
  const [state, action] = useActionState(setPathItem.bind(null, props.itemId, props.pathId), null);
  return (
    <form action={action} className="space-y-2 text-sm">
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" name="required" defaultChecked={props.required} className="h-5 w-5 accent-forest" />
        Required (counts toward progress and clearance)
      </label>
      {props.others.length > 0 && (
        <fieldset>
          <legend className="font-semibold">Unlocks after</legend>
          <div className="mt-1 flex flex-wrap gap-x-4">
            {props.others.map((o) => (
              <label key={o.id} className="flex min-h-11 items-center gap-2">
                <input type="checkbox" name="requires" value={o.id} defaultChecked={props.requires.includes(o.id)} className="h-5 w-5 accent-forest" />
                {o.title}
              </label>
            ))}
          </div>
          <p className="text-muted">Untick everything to make it available straight away.</p>
        </fieldset>
      )}
      <div className="flex items-center gap-3">
        <SubmitButton className="btn-secondary btn-sm" pendingText="Saving…">Save rules</SubmitButton>
        <FormStatus state={state} />
      </div>
    </form>
  );
}

export function PathSettingsForm(props: { versionId: string; pathId: string; title: string; description: string; grantsClearance: boolean }) {
  const [state, action] = useActionState(savePathSettings.bind(null, props.versionId, props.pathId), null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="path-settings-title" className="field-label">Title</label>
        <input id="path-settings-title" name="title" defaultValue={props.title} required maxLength={120} className="field-input" />
      </div>
      <div>
        <label htmlFor="path-settings-description" className="field-label">Description (optional)</label>
        <textarea id="path-settings-description" name="description" defaultValue={props.description} maxLength={2000} rows={3} className="field-input" />
      </div>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" name="grantsClearance" defaultChecked={props.grantsClearance} className="h-5 w-5 accent-forest" />
        Completing this path clears the person for field work
      </label>
      <FormStatus state={state} />
      <SubmitButton className="btn-secondary" pendingText="Saving…">Save settings</SubmitButton>
    </form>
  );
}

export function PublishPathPanel({ versionId, pathId, problems, number }: { versionId: string; pathId: string; problems: string[]; number: number }) {
  const [state, action] = useActionState(publishPath.bind(null, versionId, pathId), null);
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
        <p className="text-sm text-muted">Publishing version {number} locks the course list and each course’s current version.</p>
      )}
      <FormStatus state={state} />
      <button type="submit" className="btn-primary" disabled={problems.length > 0}>Publish version {number}</button>
    </form>
  );
}

export function AssignPathForm({ pathId, members, cohorts }: { pathId: string; members: AssignableMember[]; cohorts: { id: string; label: string }[] }) {
  const [state, action] = useActionState(assignPath.bind(null, pathId), null);
  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="assign-role" className="field-label">Everyone with role</label>
          <select id="assign-role" name="role" className="field-input" defaultValue="">
            <option value="">—</option>
            <option value="sales">Sales reps</option>
            <option value="tech">Technicians</option>
          </select>
        </div>
        <div>
          <label htmlFor="assign-cohort" className="field-label">Everyone in cohort</label>
          <select id="assign-cohort" name="cohortId" className="field-input" defaultValue="">
            <option value="">—</option>
            {cohorts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
      </div>
      <fieldset>
        <legend className="field-label">And/or these people</legend>
        {members.length === 0 ? (
          <p className="text-muted">No active sales reps or technicians yet.</p>
        ) : (
          <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-white">
            {members.map((m) => (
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
        )}
      </fieldset>
      <div>
        <label htmlFor="assign-path-due" className="field-label">Due date (optional, Calgary time)</label>
        <input id="assign-path-due" name="dueDate" type="date" className="field-input w-56" />
      </div>
      <p className="text-sm text-muted">People who already have this path are skipped. Courses they already have from another path are reused, not duplicated.</p>
      <FormStatus state={state} />
      <SubmitButton pendingText="Assigning…">Assign path</SubmitButton>
    </form>
  );
}
