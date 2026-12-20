"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

function shift(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Changes the preview as soon as a date is picked; previous/next day step through the rotation. */
export function PreviewDate({ date, today }: { date: string; today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (d: string) => start(() => router.push(`/admin/daily?date=${d}`, { scroll: false }));

  return (
    <form method="get" action="/admin/daily" className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); go(String(new FormData(e.currentTarget).get("date") || today)); }}>
      <Link href={`/admin/daily?date=${shift(date, -1)}`} scroll={false} className="btn-secondary btn-sm" aria-label="Previous day">‹ Prev</Link>
      <div>
        <label htmlFor="preview-date" className="field-label">Preview date</label>
        <input
          key={date}
          id="preview-date"
          name="date"
          type="date"
          defaultValue={date}
          className="field-input"
          onChange={(e) => /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && go(e.target.value)}
        />
      </div>
      <Link href={`/admin/daily?date=${shift(date, 1)}`} scroll={false} className="btn-secondary btn-sm" aria-label="Next day">Next ›</Link>
      {date !== today && <Link href="/admin/daily" scroll={false} className="btn-secondary btn-sm">Today</Link>}
      <button type="submit" className="sr-only">Preview</button>
      {pending && <span role="status" className="text-sm text-muted">Updating…</span>}
    </form>
  );
}
