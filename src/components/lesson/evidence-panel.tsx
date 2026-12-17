"use client";
import { useState } from "react";
import { submitEvidence } from "@/app/(app)/lesson/actions";
import { formatDateTime } from "@/lib/dates";
import { MAX_PHOTOS } from "@/lib/files";
import { FileList, type ListedFile } from "@/components/files/file-list";
import { FileUploader } from "@/components/files/file-uploader";

export type EvidenceItem = {
  id: string;
  revision: number;
  body: string;
  status: "pending" | "approved" | "changes_requested";
  submitted_at: string;
  comments: string | null;
  photos?: ListedFile[];
};

export function EvidencePanel(props: {
  preview: boolean;
  requirementId: string | null;
  rubric: { id: string; text: string }[];
  ready: boolean;
  approved: boolean;
  history: EvidenceItem[];
  draftPhotos?: ListedFile[];
  onSubmitted?: () => void;
}) {
  const [history, setHistory] = useState(props.history);
  const [photos, setPhotos] = useState<ListedFile[]>(props.draftPhotos ?? []);
  const [body, setBody] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = history[0];
  const canSubmit = !props.approved && latest?.status !== "pending" && latest?.status !== "approved";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (props.preview || !props.requirementId) return;
    setBusy(true);
    setError(null);
    const res = await submitEvidence(props.requirementId, body, requestKey);
    setBusy(false);
    if (!res.ok) return setError(res.message);
    setHistory((h) => [{ id: res.evidenceId, revision: res.revision, body, status: "pending", submitted_at: new Date().toISOString(), comments: null, photos }, ...h]);
    setPhotos([]);
    setBody("");
    setRequestKey(crypto.randomUUID());
    props.onSubmitted?.();
  }

  return (
    <section aria-labelledby="signoff-heading" className="space-y-4 border-t border-line pt-4">
      <h3 id="signoff-heading" className="text-lg font-black text-forest">Sign-off</h3>
      {props.rubric.length > 0 && (
        <div>
          <p className="font-semibold">Your reviewer checks that you:</p>
          <ul className="mt-1 list-disc space-y-1 pl-6">{props.rubric.map((r) => <li key={r.id}>{r.text}</li>)}</ul>
        </div>
      )}

      {props.approved || latest?.status === "approved" ? (
        <p role="status" className="rounded-xl bg-mint-soft px-4 py-3 font-bold text-mint-ink">Approved. This practical is signed off.</p>
      ) : latest?.status === "pending" ? (
        <p role="status" className="rounded-xl bg-slate-soft px-4 py-3 font-semibold text-slate-ink">
          Submitted (revision {latest.revision}) · waiting for review. You’ll see feedback here.
        </p>
      ) : latest?.status === "changes_requested" ? (
        <div role="status" className="rounded-xl bg-terracotta-soft px-4 py-3 text-terracotta-ink">
          <p className="font-bold">Revision requested</p>
          {latest.comments && <p className="mt-1">{latest.comments}</p>}
        </div>
      ) : null}

      {canSubmit && (
        props.ready ? (
          <form onSubmit={onSubmit} className="space-y-3">
            <label htmlFor="evidence-body" className="field-label">
              {latest ? "Describe what you changed" : "Describe what you did"}
            </label>
            <textarea id="evidence-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={10000} rows={5} className="field-input" required />
            <fieldset className="space-y-2">
              <legend className="field-label">Photos (optional)</legend>
              <FileList files={photos} compact canRemove={!props.preview} onRemoved={(id) => setPhotos((p) => p.filter((x) => x.id !== id))} />
              {props.preview || !props.requirementId ? (
                <p className="text-sm text-muted">Photo upload is off in preview.</p>
              ) : (
                <FileUploader
                  kind="evidence_photo"
                  targetId={props.requirementId}
                  label={photos.length ? "Add another photo" : "Add photos"}
                  hint={`Up to ${MAX_PHOTOS} photos: JPEG, PNG or WebP, 5 MB each. Location data is removed.`}
                  multiple
                  disabled={photos.length >= MAX_PHOTOS}
                  onUploaded={(f) => setPhotos((p) => [...p, { id: f.id, filename: f.filename, caption: f.caption, mime: f.mime, size: f.size }])}
                />
              )}
            </fieldset>
            {error && <p role="alert" className="rounded-xl bg-terracotta-soft px-4 py-3 font-semibold text-terracotta-ink">{error}</p>}
            <button type="submit" className="btn-primary" disabled={props.preview || busy || !body.trim()}>
              {props.preview ? "Submitting is off in preview" : busy ? "Submitting…" : latest ? "Resubmit for sign-off" : "Submit for sign-off"}
            </button>
          </form>
        ) : (
          <p className="text-muted">Finish the reading, practice and quiz first, then submit here for sign-off.</p>
        )
      )}

      {history.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-bold text-forest">Your submissions ({history.length})</summary>
          <ul className="mt-2 space-y-2">
            {history.map((h) => (
              <li key={h.id} className="rounded-xl bg-ivory p-3">
                <p className="font-semibold">
                  Revision {h.revision} · {formatDateTime(h.submitted_at)} ·{" "}
                  {h.status === "approved" ? "Approved" : h.status === "pending" ? "Waiting for review" : "Revision requested"}
                </p>
                <p className="whitespace-pre-wrap">{h.body}</p>
                {h.photos && h.photos.length > 0 && <div className="mt-2"><FileList files={h.photos} compact /></div>}
                {h.comments && <p className="mt-1 text-terracotta-ink">Feedback: {h.comments}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
