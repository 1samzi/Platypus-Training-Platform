import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui";
import { Notice } from "@/components/form-status";
import { DailyCard } from "@/components/daily-card";
import { calgaryToday, getDailyEntries, previewDaily, type DailyEntry } from "@/lib/daily.server";
import { AUDIENCE_LABEL } from "@/lib/library";
import { formatDate } from "@/lib/dates";
import { PreviewDate } from "./preview-date";
import { QuoteLibrary } from "./quote-library";

export const metadata: Metadata = { title: "Daily cards" };

function EntryRow({ e }: { e: DailyEntry }) {
  return (
    <li>
      <Link href={`/admin/daily/${e.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-2 px-5 py-3" data-testid={`daily-${e.quote}`}>
        <span className="min-w-0">
          <span className="block font-bold text-forest">“{e.quote}”</span>
          <span className="text-sm text-muted">
            {e.local_date ? formatDate(`${e.local_date}T18:00:00Z`) : `#${e.position}`}
            {e.theme && <> · {e.theme}</>} · {AUDIENCE_LABEL[e.audience]}
            {e.verse_reference && <> · {e.verse_reference}</>}
          </span>
        </span>
        <span className="flex gap-2">
          {e.verse_text && e.verse_permission !== "granted" && <span className="badge bg-slate-soft text-slate-ink">Reference only</span>}
          <span className={`badge ${e.status === "published" ? "bg-mint-soft text-mint-ink" : e.status === "draft" ? "bg-pink-soft text-forest" : "bg-line text-muted"}`}>
            {e.status === "published" ? "Published" : e.status === "draft" ? "Draft" : "Archived"}
          </span>
        </span>
      </Link>
    </li>
  );
}

export default async function AdminDaily({ searchParams }: PageProps<"/admin/daily">) {
  const member = await requireRole("admin");
  const sp = await searchParams;
  const today = calgaryToday();
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const [{ entries, error }, sales, tech] = await Promise.all([
    getDailyEntries(),
    previewDaily(member.org_id, "sales", date),
    previewDaily(member.org_id, "tech", date),
  ]);
  const library = entries.filter((e) => e.in_library);
  const rotation = entries.filter((e) => !e.local_date && !e.in_library);
  const dated = entries.filter((e) => e.local_date);
  const drafts = entries.filter((e) => e.status === "draft").length;

  return (
    <>
      <PageHeader eyebrow="Admin" title="Daily cards">
        <p className="max-w-prose text-lg text-muted">
          {library.length
            ? "Each day the app draws a quote from the library at random, changing at midnight in Calgary. Nothing repeats until every quote has had its turn. Add a dated card only when you want something particular on a day."
            : "One card per Calgary calendar day, changing at midnight. A dated card replaces the rotation on its day."}{" "}
          Verses are optional for learners and never affect training.
        </p>
      </PageHeader>
      {sp.deleted === "1" && <div className="mb-4"><Notice tone="success">Card deleted.</Notice></div>}

      <section aria-labelledby="preview-heading" className="mb-8 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="preview-heading" className="text-lg font-black text-ink">
            Preview · {date === today ? "today" : formatDate(`${date}T18:00:00Z`)}
          </h2>
          <PreviewDate date={date} today={today} />
        </div>
        <p className="text-sm text-muted">
          Shows only <strong>published</strong> cards, exactly as learners will see them on that day.
          {drafts > 0 && <> {drafts} draft card{drafts === 1 ? " is" : "s are"} not included until published.</>}
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          {([["Sales reps", sales], ["Technicians", tech]] as const).map(([label, card]) => (
            <div key={label} className="space-y-2">
              <p className="text-sm font-bold tracking-wide text-muted uppercase">{label} see</p>
              {card ? <DailyCard card={card} dayLabel={date === today ? "Today" : formatDate(`${date}T18:00:00Z`)} /> : <EmptyState title="No card">Nothing is published for this audience, so the card is hidden.</EmptyState>}
            </div>
          ))}
        </div>
      </section>

      <div className="mb-4 flex justify-end">
        <Link href="/admin/daily/new" className={library.length ? "btn-secondary" : "btn-primary"}>{library.length ? "Add a dated card" : "New card"}</Link>
      </div>
      {error ? (
        <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">Could not load daily cards. Refresh to retry.</p>
      ) : (
        <>
        {library.length > 0 && <QuoteLibrary quotes={library} params={sp} />}
        <div className="grid gap-6 lg:grid-cols-2">
          {(!library.length || rotation.length > 0) && <section aria-labelledby="rotation-heading">
            <h2 id="rotation-heading" className="mb-3 text-lg font-black text-ink">{library.length ? "Older rotation" : "Rotation"} ({rotation.length})</h2>
            {library.length > 0 && <p className="mb-3 text-sm text-muted">Not used while the quote library is loaded.</p>}
            {rotation.length ? (
              <ul className="card divide-y divide-line p-0 sm:p-0">{rotation.map((e) => <EntryRow key={e.id} e={e} />)}</ul>
            ) : (
              <EmptyState title="No rotation yet">Add a few cards; learners see one per day in order.</EmptyState>
            )}
          </section>}
          <section aria-labelledby="dated-heading">
            <h2 id="dated-heading" className="mb-3 text-lg font-black text-ink">Dated cards ({dated.length})</h2>
            {dated.length ? (
              <ul className="card divide-y divide-line p-0 sm:p-0">{dated.map((e) => <EntryRow key={e.id} e={e} />)}</ul>
            ) : (
              <EmptyState title="No dated cards">Use a dated card for a holiday or a team event.</EmptyState>
            )}
          </section>
        </div>
        </>
      )}
    </>
  );
}
