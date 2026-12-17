"use client";
import { useState } from "react";
import { formatBytes, PDF } from "@/lib/files";
import { removeFile } from "@/app/(app)/files/actions";

export type ListedFile = { id: string; filename: string; caption: string; mime: string; size: number };

/** Files a person may open. Links go through /files/<id>, which checks access every time. */
export function FileList(props: { files: ListedFile[]; canRemove?: boolean; onRemoved?: (id: string) => void; compact?: boolean; empty?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function remove(f: ListedFile) {
    if (!window.confirm(`Remove “${f.filename}”?`)) return;
    setBusy(f.id);
    setError(null);
    const res = await removeFile(f.id);
    setBusy(null);
    if (!res.ok) return setError(res.message ?? "Could not remove the file.");
    props.onRemoved?.(f.id);
  }

  if (!props.files.length) return props.empty ? <p className="text-muted">{props.empty}</p> : null;
  return (
    <div className="space-y-2">
      <ul className={props.compact ? "flex flex-wrap gap-3" : "space-y-3"}>
        {props.files.map((f) => {
          const pdf = f.mime === PDF;
          return (
            <li key={f.id} className={props.compact ? "w-28" : "flex flex-wrap items-center gap-3 rounded-xl bg-ivory p-3"} data-testid={`file-${f.filename}`}>
              {pdf ? (
                <span aria-hidden="true" className="flex h-14 w-11 shrink-0 items-center justify-center rounded-md bg-terracotta-soft text-xs font-black text-terracotta-ink">PDF</span>
              ) : (
                <a href={`/files/${f.id}`} target="_blank" rel="noopener" className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived signed URLs cannot use next/image */}
                  <img src={`/files/${f.id}`} alt={f.caption || f.filename} className={`${props.compact ? "h-28 w-28" : "h-14 w-14"} rounded-md bg-line object-cover`} loading="lazy" />
                </a>
              )}
              {!props.compact && (
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{f.caption || f.filename}</p>
                  <p className="text-sm text-muted">{f.caption ? `${f.filename} · ` : ""}{formatBytes(f.size)}</p>
                </div>
              )}
              {!props.compact && (
                <div className="flex flex-wrap gap-2">
                  <a href={`/files/${f.id}`} target="_blank" rel="noopener" className="btn-secondary btn-sm" aria-label={`Open ${f.filename}`}>Open</a>
                  <a href={`/files/${f.id}?download=1`} className="btn-secondary btn-sm" aria-label={`Download ${f.filename}`}>Download</a>
                  {props.canRemove && (
                    <button type="button" className="btn-secondary btn-sm" disabled={busy === f.id} onClick={() => remove(f)} aria-label={`Remove ${f.filename}`}>
                      {busy === f.id ? "Removing…" : "Remove"}
                    </button>
                  )}
                </div>
              )}
              {props.compact && props.canRemove && (
                <button type="button" className="mt-1 text-sm font-bold text-terracotta-ink underline" disabled={busy === f.id} onClick={() => remove(f)} aria-label={`Remove ${f.filename}`}>
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="font-semibold text-terracotta-ink">{error}</p>}
    </div>
  );
}
