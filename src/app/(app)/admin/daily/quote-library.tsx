import Link from "next/link";
import { SubmitButton } from "@/components/submit-button";
import type { DailyEntry } from "@/lib/daily.server";
import { setQuoteOn } from "./actions";

const PAGE = 20;
type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

/** The quotes the app draws from, with search, theme filter and an on/off switch for each. */
export function QuoteLibrary({ quotes, params }: { quotes: DailyEntry[]; params: Params }) {
  const q = one(params.q).slice(0, 80);
  const theme = one(params.theme);
  const themes = [...new Set(quotes.map((e) => e.theme).filter(Boolean))].sort();
  const needle = q.toLowerCase();
  const found = quotes.filter(
    (e) =>
      (!theme || (theme === "off" ? e.status !== "published" : e.theme === theme)) &&
      (!needle || `${e.quote} ${e.verse_reference} ${e.verse_text}`.toLowerCase().includes(needle)),
  );
  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(one(params.page), 10) || 1));
  const on = quotes.filter((e) => e.status === "published").length;
  const href = (n: number) => {
    const qs = new URLSearchParams();
    for (const [k, v] of [["date", one(params.date)], ["q", q], ["theme", theme], ["page", n > 1 ? String(n) : ""]] as const) if (v) qs.set(k, v);
    return `/admin/daily?${qs}#library`;
  };

  return (
    <section aria-labelledby="library" className="card mb-6 space-y-4" data-testid="quote-library">
      <div>
        <h2 id="library" className="scroll-mt-24 text-lg font-black text-ink">Quote library</h2>
        <p className="text-sm text-muted">{on} of {quotes.length} quotes on. Turn off any you don’t want shown. People who hide verses get a quote without faith wording.</p>
      </div>
      <form method="get" action="/admin/daily#library" className="flex flex-wrap items-end gap-3" aria-label="Find quotes">
        {one(params.date) && <input type="hidden" name="date" value={one(params.date)} />}
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor="lib-q" className="field-label">Search</label>
          <input id="lib-q" name="q" type="search" defaultValue={q} maxLength={80} placeholder="Word or reference" className="field-input" />
        </div>
        <div>
          <label htmlFor="lib-theme" className="field-label">Show</label>
          <select id="lib-theme" name="theme" defaultValue={theme} className="field-input">
            <option value="">All themes</option>
            {themes.map((t) => <option key={t} value={t}>{t}</option>)}
            <option value="off">Turned off</option>
          </select>
        </div>
        <button type="submit" className="btn-secondary">Find</button>
      </form>

      {found.length === 0 ? (
        <p className="text-muted">No quotes match.</p>
      ) : (
        <ul className="divide-y divide-line">
          {found.slice((page - 1) * PAGE, page * PAGE).map((e) => {
            const isOn = e.status === "published";
            return (
              <li key={e.id} className="flex items-start justify-between gap-4 py-3" data-testid="library-quote" data-on={isOn}>
                <div className={`min-w-0 ${isOn ? "" : "opacity-70"}`}>
                  <Link href={`/admin/daily/${e.id}`} className="font-bold text-ink underline-offset-4 hover:underline">{e.quote}</Link>
                  {e.verse_text && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{e.verse_text}</p>}
                  <p className="mt-0.5 text-xs text-muted">{[e.verse_reference, e.theme].filter(Boolean).join(" · ")}{!isOn && " · Off"}</p>
                </div>
                <form action={setQuoteOn.bind(null, e.id, !isOn)} className="shrink-0">
                  <SubmitButton className="btn-secondary btn-sm" pendingText="Saving…">
                    {isOn ? "Turn off" : "Turn on"}<span className="sr-only">: {e.quote}</span>
                  </SubmitButton>
                </form>
              </li>
            );
          })}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="Quote pages" className="flex items-center justify-between gap-3 text-sm">
          {page > 1 ? <Link href={href(page - 1)} className="btn-secondary btn-sm">← Previous</Link> : <span />}
          <span className="text-muted">Page {page} of {pages} · {found.length} quotes</span>
          {page < pages ? <Link href={href(page + 1)} className="btn-secondary btn-sm">Next →</Link> : <span />}
        </nav>
      )}
    </section>
  );
}
