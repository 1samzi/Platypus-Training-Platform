"use client";
import { useActionState, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { keepValuesOnSubmit } from "@/components/keep-values";
import { SubmitButton } from "@/components/submit-button";
import { AUDIENCES, AUDIENCE_LABEL, CONTENT_STATUSES } from "@/lib/library";
import type { DailyEntry } from "@/lib/daily.server";
import { saveDaily } from "./actions";

const STATUS_LABEL = { draft: "Draft (admins only)", published: "Published", archived: "Archived (hidden)" };
const PERMISSION_LABEL = {
  none: "No permission recorded: show the reference only",
  pending: "Permission requested: show the reference only",
  granted: "Permission confirmed: show the verse text",
};

export function DailyForm({ entry, datedOnly = false }: { entry: DailyEntry | null; datedOnly?: boolean }) {
  const [state, action, pending] = useActionState(saveDaily.bind(null, entry?.id ?? null), null);
  const [dated, setDated] = useState(entry ? Boolean(entry.local_date) : datedOnly);
  return (
    <form onSubmit={keepValuesOnSubmit(action)} className="card space-y-5" aria-label={entry ? "Edit daily card" : "New daily card"}>
      <fieldset className="space-y-3">
        <legend className="text-base font-black text-ink">When it shows</legend>
        {entry?.in_library && <p className="text-muted">Part of the quote library: the app draws it at random. Archive it to stop it appearing.</p>}
        {datedOnly && <p className="text-muted">On its date, this card replaces the quote drawn from the library.</p>}
        {!entry?.in_library && !datedOnly && <>
        <label className="flex items-center gap-3">
          <input type="radio" name="kind" checked={!dated} onChange={() => setDated(false)} className="h-5 w-5 accent-pink" />
          <span><strong>In the rotation</strong> <span className="text-muted">· one card per Calgary day, in order</span></span>
        </label>
        <label className="flex items-center gap-3">
          <input type="radio" name="kind" checked={dated} onChange={() => setDated(true)} className="h-5 w-5 accent-pink" />
          <span><strong>On a specific date</strong> <span className="text-muted">· replaces the rotation that day</span></span>
        </label>
        </>}
        <div className="grid gap-4 sm:grid-cols-2">
          {dated ? (
            <div>
              <label htmlFor="d-date" className="field-label">Date (Calgary)</label>
              <input id="d-date" name="local_date" type="date" required defaultValue={entry?.local_date ?? ""} className="field-input" />
            </div>
          ) : entry?.in_library ? (
            <>
              <input type="hidden" name="local_date" value="" />
              <input type="hidden" name="position" value={entry.position} />
            </>
          ) : (
            <div>
              <input type="hidden" name="local_date" value="" />
              <label htmlFor="d-position" className="field-label">Order in rotation</label>
              <input id="d-position" name="position" type="number" min={0} max={10000} defaultValue={entry?.position ?? 0} className="field-input" />
            </div>
          )}
          <div>
            <label htmlFor="d-audience" className="field-label">Who sees it</label>
            <select id="d-audience" name="audience" defaultValue={entry?.audience ?? "everyone"} className="field-input">
              {AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
            </select>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-base font-black text-ink">Card</legend>
        <div>
          <label htmlFor="d-theme" className="field-label">Theme</label>
          <input id="d-theme" name="theme" maxLength={60} defaultValue={entry?.theme} className="field-input" placeholder="e.g. Courage" />
        </div>
        <div>
          <label htmlFor="d-quote" className="field-label">Quote <span className="font-normal text-muted">(original wording)</span></label>
          <textarea id="d-quote" name="quote" required rows={2} maxLength={300} defaultValue={entry?.quote} className="field-input" />
        </div>
        <div>
          <label htmlFor="d-action" className="field-label">Daily challenge</label>
          <input id="d-action" name="action" maxLength={300} defaultValue={entry?.action} className="field-input" />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-base font-black text-ink">Verse <span className="text-base font-normal text-muted">(optional; learners can hide it)</span></legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="d-ref" className="field-label">Reference</label>
            <input id="d-ref" name="verse_reference" maxLength={80} defaultValue={entry?.verse_reference} className="field-input" placeholder="e.g. Psalm 56:3" />
          </div>
          <div>
            <label htmlFor="d-translation" className="field-label">Translation</label>
            <input id="d-translation" name="translation" maxLength={40} defaultValue={entry?.translation} className="field-input" placeholder="e.g. NIV" />
          </div>
        </div>
        <div>
          <label htmlFor="d-text" className="field-label">Verse text</label>
          <textarea id="d-text" name="verse_text" rows={3} maxLength={1000} defaultValue={entry?.verse_text} className="field-input" aria-describedby="d-text-help" />
          <p id="d-text-help" className="mt-1 text-sm text-muted">Shown only once permission for this translation is confirmed. Until then learners see the reference.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="d-permission" className="field-label">Permission</label>
            <select id="d-permission" name="verse_permission" defaultValue={entry?.verse_permission ?? "none"} className="field-input">
              {(["none", "pending", "granted"] as const).map((p) => <option key={p} value={p}>{PERMISSION_LABEL[p]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="d-source" className="field-label">Source or permission note</label>
            <input id="d-source" name="verse_source" maxLength={300} defaultValue={entry?.verse_source} className="field-input" />
          </div>
        </div>
      </fieldset>

      <div>
        <label htmlFor="d-status" className="field-label">Status</label>
        <select id="d-status" name="status" defaultValue={entry?.status ?? "draft"} className="field-input sm:max-w-xs">
          {CONTENT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
      </div>
      <FormStatus state={state} />
      <SubmitButton pending={pending} pendingText="Saving…">{entry ? "Save changes" : "Create card"}</SubmitButton>
    </form>
  );
}
