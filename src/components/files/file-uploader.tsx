"use client";
import { useId, useRef, useState } from "react";
import { publicEnv } from "@/lib/env";
import { ACCEPT, claimedMime, formatBytes, precheck, type FileKind } from "@/lib/files";
import { finishUpload, startEvidenceUpload, startLessonUpload, type UploadedFile } from "@/app/(app)/files/actions";

type Item = { key: string; name: string; size: number; progress: number; state: "uploading" | "checking" | "done" | "error"; message?: string };

/** Sends the bytes straight to storage with the one-time URL, reporting progress. */
function put(url: string, file: File, onProgress: (p: number) => void) {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("apikey", publicEnv.supabaseKey);
    xhr.setRequestHeader("content-type", claimedMime(file.name, file.type));
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(file);
  });
}

export function FileUploader(props: {
  kind: FileKind;
  targetId: string;
  label: string;
  hint: string;
  multiple?: boolean;
  disabled?: boolean;
  withCaption?: boolean;
  onUploaded: (file: UploadedFile) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [caption, setCaption] = useState("");
  const busy = items.some((i) => i.state === "uploading" || i.state === "checking");

  const update = (key: string, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  async function send(file: File) {
    const key = crypto.randomUUID();
    setItems((list) => [...list.filter((i) => i.state !== "done"), { key, name: file.name, size: file.size, progress: 0, state: "uploading" }]);
    const problem = precheck(props.kind, file);
    if (problem) return update(key, { state: "error", message: problem });
    const meta = { name: file.name, type: file.type, size: file.size, caption: props.withCaption ? caption : undefined };
    const started = props.kind === "lesson_material" ? await startLessonUpload(props.targetId, meta) : await startEvidenceUpload(props.targetId, meta);
    if (!started.ok) return update(key, { state: "error", message: started.message });
    const sent = await put(started.url, file, (progress) => update(key, { progress }));
    if (!sent) return update(key, { state: "error", message: "The upload stopped. Check your connection and try again." });
    update(key, { state: "checking", progress: 100 });
    const done = await finishUpload(started.id);
    if (!done.ok) return update(key, { state: "error", message: done.message });
    update(key, { state: "done" });
    props.onUploaded(done.file);
  }

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    for (const f of files) await send(f);
    if (props.withCaption) setCaption("");
  }

  return (
    <div className="space-y-3">
      {props.withCaption && (
        <div>
          <label htmlFor={`${id}-caption`} className="field-label">Caption (optional)</label>
          <input id={`${id}-caption`} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} className="field-input" placeholder="For example: Door script, printable" />
        </div>
      )}
      <div>
        <input
          ref={input}
          id={id}
          type="file"
          accept={ACCEPT[props.kind]}
          multiple={props.multiple}
          disabled={props.disabled || busy}
          onChange={onChange}
          className="sr-only"
          tabIndex={-1}
          aria-describedby={`${id}-hint`}
        />
        <label
          htmlFor={id}
          className={`btn-secondary cursor-pointer ${props.disabled || busy ? "pointer-events-none opacity-50" : ""}`}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              input.current?.click();
            }
          }}
          tabIndex={props.disabled || busy ? -1 : 0}
          role="button"
          aria-disabled={props.disabled || busy}
        >
          {busy ? "Uploading…" : props.label}
        </label>
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{props.hint}</p>
      </div>
      {items.length > 0 && (
        <ul className="space-y-2" aria-live="polite">
          {items.map((i) => (
            <li key={i.key} className="rounded-xl bg-ivory p-3 text-sm" data-testid="upload-item">
              <p className="flex justify-between gap-2 font-semibold">
                <span className="min-w-0 truncate">{i.name}</span>
                <span className="shrink-0 text-muted">{formatBytes(i.size)}</span>
              </p>
              {(i.state === "uploading" || i.state === "checking") && (
                <div className="mt-2">
                  <div className="h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-label={`Uploading ${i.name}`} aria-valuenow={i.progress} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full bg-pink transition-all" style={{ width: `${i.progress}%` }} />
                  </div>
                  <p className="mt-1 text-muted">{i.state === "checking" ? "Checking the file…" : `${i.progress}%`}</p>
                </div>
              )}
              {i.state === "done" && <p className="mt-1 font-bold text-mint-ink">Uploaded.</p>}
              {i.state === "error" && <p role="alert" className="mt-1 font-semibold text-terracotta-ink">{i.message}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
