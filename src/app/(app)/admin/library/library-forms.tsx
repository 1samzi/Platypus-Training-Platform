"use client";
import { useActionState, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { keepValuesOnSubmit } from "@/components/keep-values";
import { SubmitButton } from "@/components/submit-button";
import {
  AUDIENCES,
  AUDIENCE_LABEL,
  CONTENT_STATUSES,
  FORMATS,
  FORMAT_LABEL,
  RIGHTS,
  RIGHTS_LABEL,
  type Resource,
  type ResourceFormat,
  type Shelf,
} from "@/lib/library";
import { createShelf, deleteShelf, renameShelf, saveResource } from "./actions";

const STATUS_LABEL = { draft: "Draft (admins only)", published: "Published (visible to learners)", archived: "Archived (hidden)" };

export function ResourceForm({ resource, shelves }: { resource: Resource | null; shelves: Shelf[] }) {
  const [state, action, pending] = useActionState(saveResource.bind(null, resource?.id ?? null), null);
  const [format, setFormat] = useState<ResourceFormat>(resource?.format ?? "book");
  const isVideo = format === "video";
  return (
    <form onSubmit={keepValuesOnSubmit(action)} className="card space-y-5" aria-label={resource ? "Edit library item" : "New library item"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="r-title" className="field-label">Title</label>
          <input id="r-title" name="title" required maxLength={160} defaultValue={resource?.title} className="field-input" />
        </div>
        <div>
          <label htmlFor="r-format" className="field-label">Format</label>
          <select id="r-format" name="format" value={format} onChange={(e) => setFormat(e.target.value as ResourceFormat)} className="field-input">
            {FORMATS.map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="r-shelf" className="field-label">Shelf</label>
          <select id="r-shelf" name="shelf_id" required defaultValue={resource?.shelf_id ?? shelves[0]?.id} className="field-input">
            {shelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="r-author" className="field-label">{isVideo ? "Speaker" : "Author"}</label>
          <input id="r-author" name="author" maxLength={120} defaultValue={resource?.author} className="field-input" />
        </div>
        <div>
          <label htmlFor="r-minutes" className="field-label">Length in minutes <span className="font-normal text-muted">(optional)</span></label>
          <input id="r-minutes" name="minutes" type="number" min={1} max={600} inputMode="numeric" defaultValue={resource?.minutes ?? ""} className="field-input" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="r-url" className="field-label">{isVideo ? "YouTube or Vimeo link" : "Authorized link"} <span className="font-normal text-muted">(optional)</span></label>
          <input id="r-url" name="url" type="url" inputMode="url" maxLength={2000} defaultValue={resource?.url ?? ""} className="field-input" placeholder="https://" aria-describedby="r-url-help" />
          <p id="r-url-help" className="mt-1 text-sm text-muted">
            {isVideo ? "Embedded with a privacy-friendly player." : "Link to the publisher or an official page. Never upload or paste whole books or videos without rights."}
          </p>
        </div>
        <div>
          <label htmlFor="r-audience" className="field-label">Who sees it</label>
          <select id="r-audience" name="audience" defaultValue={resource?.audience ?? "everyone"} className="field-input">
            {AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="r-status" className="field-label">Status</label>
          <select id="r-status" name="status" defaultValue={resource?.status ?? "draft"} className="field-input">
            {CONTENT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
      </div>

      <fieldset className="space-y-4">
        <legend className="text-lg font-black text-forest">What learners read</legend>
        {isVideo && (
          <div>
            <label htmlFor="r-purpose" className="field-label">Why watch it</label>
            <input id="r-purpose" name="purpose" maxLength={500} defaultValue={resource?.purpose} className="field-input" />
          </div>
        )}
        {!isVideo && <input type="hidden" name="purpose" value={resource?.purpose ?? ""} />}
        <div>
          <label htmlFor="r-takeaway" className="field-label">Takeaway <span className="font-normal text-muted">(in your own words)</span></label>
          <textarea id="r-takeaway" name="takeaway" rows={4} maxLength={2000} defaultValue={resource?.takeaway} className="field-input" />
        </div>
        <div>
          <label htmlFor="r-exercise" className="field-label">Practice question</label>
          <input id="r-exercise" name="exercise" maxLength={500} defaultValue={resource?.exercise} className="field-input" />
        </div>
        <div>
          <label htmlFor="r-next" className="field-label">Next action</label>
          <input id="r-next" name="next_action" maxLength={300} defaultValue={resource?.next_action} className="field-input" />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-lg font-black text-forest">Rights</legend>
        <div>
          <label htmlFor="r-rights" className="field-label">Usage rights</label>
          <select id="r-rights" name="rights" defaultValue={resource?.rights ?? "pending"} className="field-input">
            {RIGHTS.map((r) => <option key={r} value={r}>{RIGHTS_LABEL[r]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="r-source" className="field-label">Source or permission note</label>
          <input id="r-source" name="source" maxLength={300} defaultValue={resource?.source} className="field-input" />
        </div>
        <p className="text-sm text-muted sm:col-span-2">Items cannot be published until their rights are confirmed.</p>
      </fieldset>

      <FormStatus state={state} />
      <SubmitButton pending={pending} pendingText="Saving…">{resource ? "Save changes" : "Create item"}</SubmitButton>
    </form>
  );
}

export function NewShelfForm() {
  const [state, action] = useActionState(createShelf, null);
  return (
    <form action={action} className="space-y-2">
      <label htmlFor="shelf-new" className="field-label">New shelf</label>
      <div className="flex gap-2">
        <input id="shelf-new" name="name" required maxLength={60} className="field-input" placeholder="e.g. Weekly drills" />
        <SubmitButton className="btn-secondary shrink-0" pendingText="Adding…">Add</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function ShelfRow({ shelf, count }: { shelf: Shelf; count: number }) {
  const [renameState, rename] = useActionState(renameShelf.bind(null, shelf.id), null);
  const [deleteState, remove] = useActionState(deleteShelf.bind(null, shelf.id), null);
  return (
    <li className="space-y-2 py-3">
      <form action={rename} className="flex gap-2">
        <label htmlFor={`shelf-${shelf.id}`} className="sr-only">Shelf name</label>
        <input id={`shelf-${shelf.id}`} name="name" defaultValue={shelf.name} maxLength={60} className="field-input" />
        <SubmitButton className="btn-secondary btn-sm shrink-0" pendingText="…">Rename</SubmitButton>
      </form>
      <div className="flex items-center justify-between gap-2 text-sm text-muted">
        <span>{count} {count === 1 ? "item" : "items"}</span>
        {count === 0 && (
          <form action={remove}>
            <button type="submit" className="font-bold text-terracotta-ink underline underline-offset-4">
              Remove shelf<span className="sr-only"> {shelf.name}</span>
            </button>
          </form>
        )}
      </div>
      <FormStatus state={renameState ?? deleteState} />
    </li>
  );
}
