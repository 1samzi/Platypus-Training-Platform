"use client";
import { useEffect, useRef, useState } from "react";
import { saveNote } from "@/app/(app)/lesson/actions";

export function NotesPanel({ lineageId, initial }: { lineageId: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(text);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function onChange(v: string) {
    setText(v);
    latest.current = v;
    setStatus("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const res = await saveNote(lineageId, latest.current);
      setStatus(res.ok ? "saved" : "error");
    }, 800);
  }

  return (
    <section className="card space-y-3" aria-labelledby="notes-heading">
      <div className="flex items-baseline justify-between">
        <h2 id="notes-heading" className="text-xl font-black text-forest">My notes</h2>
        <span className="text-sm text-muted" aria-live="polite">
          {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Not saved, keep typing to retry" : "Only you can see these"}
        </span>
      </div>
      <label htmlFor="lesson-notes" className="sr-only">My private notes for this lesson</label>
      <textarea
        id="lesson-notes"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        maxLength={10000}
        rows={4}
        className="field-input min-h-28"
        placeholder="Write anything you want to remember. Only you can see this."
      />
    </section>
  );
}
