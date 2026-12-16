import type { Metadata } from "next";
import Link from "next/link";
import { requireLearner } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui";
import { ResourceCard } from "@/components/library/resource-bits";
import { getLibrary, getMySaved } from "@/lib/library.server";
import {
  DURATIONS,
  DURATION_LABEL,
  FORMATS,
  FORMAT_LABEL,
  filterResources,
  hasFilters,
  libraryHref,
  parseLibraryFilters,
} from "@/lib/library";

export const metadata: Metadata = { title: "Library" };

export default async function Library({ searchParams }: PageProps<"/library">) {
  await requireLearner();
  const f = parseLibraryFilters(await searchParams);
  const [{ shelves, resources, error }, saved] = await Promise.all([getLibrary({ publishedOnly: true }), getMySaved()]);
  const results = filterResources(resources, f, saved);
  const filtered = hasFilters(f);

  return (
    <>
      <PageHeader eyebrow="Library" title="Library">
        <p className="max-w-prose text-lg text-muted">
          Books, demonstrations, scripts and field guides. Everything here is optional and never changes your training
          progress.
        </p>
      </PageHeader>

      <form method="get" action="/library" role="search" className="card mb-6 space-y-4" aria-label="Search the library">
        <div>
          <label htmlFor="lib-q" className="field-label">Search</label>
          <div className="flex gap-2">
            <input id="lib-q" name="q" type="search" defaultValue={f.q} maxLength={100} className="field-input" placeholder="Title, author or topic" />
            <button type="submit" className="btn-primary shrink-0">Search</button>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label htmlFor="lib-shelf" className="field-label">Shelf</label>
            <select id="lib-shelf" name="shelf" defaultValue={f.shelf ?? ""} className="field-input">
              <option value="">All shelves</option>
              {shelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="lib-format" className="field-label">Format</label>
            <select id="lib-format" name="format" defaultValue={f.format ?? ""} className="field-input">
              <option value="">Any format</option>
              {FORMATS.map((x) => <option key={x} value={x}>{FORMAT_LABEL[x]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="lib-duration" className="field-label">Length</label>
            <select id="lib-duration" name="duration" defaultValue={f.duration ?? ""} className="field-input">
              <option value="">Any length</option>
              {DURATIONS.map((x) => <option key={x} value={x}>{DURATION_LABEL[x]}</option>)}
            </select>
          </div>
          <label className="flex min-h-11 items-center gap-3 self-end font-bold">
            <input type="checkbox" name="saved" value="1" defaultChecked={f.saved} className="h-5 w-5 accent-pink" />
            Saved only
          </label>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="btn-secondary btn-sm">Apply filters</button>
          {filtered && <Link href="/library" className="btn-sm inline-flex items-center font-bold text-forest underline underline-offset-4">Clear</Link>}
        </div>
      </form>

      {error ? (
        <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">
          We could not load the library. Refresh the page to retry.
        </p>
      ) : resources.length === 0 ? (
        <EmptyState title="The library is empty">
          Books, demonstrations, scripts and field guides your admin publishes will appear here.
        </EmptyState>
      ) : filtered ? (
        <section aria-labelledby="results">
          <h2 id="results" className="mb-3 text-2xl font-black text-forest" aria-live="polite">
            {results.length === 0 ? "No matches" : `${results.length} ${results.length === 1 ? "result" : "results"}`}
          </h2>
          {results.length === 0 ? (
            <EmptyState title="Nothing matches those filters" action={<Link href="/library" className="btn-secondary">Show everything</Link>}>
              {f.saved ? "You have not saved anything that matches. Use Save on any item to keep it here." : "Try a shorter search or fewer filters."}
            </EmptyState>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {results.map((r) => <ResourceCard key={r.id} r={r} saved={saved.has(r.id)} />)}
            </ul>
          )}
        </section>
      ) : (
        <div className="space-y-8">
          {saved.size > 0 && (
            <p>
              <Link href={libraryHref(f, { saved: true })} className="font-bold text-forest underline underline-offset-4">
                Your saved items ({saved.size}) →
              </Link>
            </p>
          )}
          {shelves.map((s) => {
            const items = resources.filter((r) => r.shelf_id === s.id);
            if (!items.length) return null;
            return (
              <section key={s.id} aria-labelledby={`shelf-${s.id}`}>
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h2 id={`shelf-${s.id}`} className="text-2xl font-black text-forest">{s.name}</h2>
                  <Link href={libraryHref(f, { shelf: s.id })} className="text-sm font-bold text-forest underline underline-offset-4">
                    See shelf<span className="sr-only"> {s.name}</span>
                  </Link>
                </div>
                <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {items.map((r) => <ResourceCard key={r.id} r={r} saved={saved.has(r.id)} />)}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
