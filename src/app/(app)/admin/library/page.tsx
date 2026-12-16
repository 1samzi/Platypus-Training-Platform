import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui";
import { Notice } from "@/components/form-status";
import { getLibrary } from "@/lib/library.server";
import { AUDIENCE_LABEL, CONTENT_STATUSES, FORMAT_LABEL, type ContentStatus } from "@/lib/library";
import { NewShelfForm, ShelfRow } from "./library-forms";

export const metadata: Metadata = { title: "Library" };

const TAB_LABEL: Record<ContentStatus, string> = { draft: "Drafts", published: "Published", archived: "Archived" };
const STATUS_BADGE: Record<ContentStatus, string> = {
  draft: "bg-pink-soft text-forest",
  published: "bg-mint-soft text-mint-ink",
  archived: "bg-line text-muted",
};

export default async function AdminLibrary({ searchParams }: PageProps<"/admin/library">) {
  await requireRole("admin");
  const sp = await searchParams;
  const tab: ContentStatus = CONTENT_STATUSES.includes(sp.status as ContentStatus) ? (sp.status as ContentStatus) : "published";
  const { shelves, resources, error } = await getLibrary({ publishedOnly: false });
  const counts = Object.fromEntries(CONTENT_STATUSES.map((s) => [s, resources.filter((r) => r.status === s).length]));
  const shown = resources.filter((r) => r.status === tab);
  const shelfName = new Map(shelves.map((s) => [s.id, s.name]));

  return (
    <>
      <PageHeader eyebrow="Admin" title="Library">
        <p className="text-lg text-muted">Books, links, videos, scripts and field guides. Optional: none of it affects progress.</p>
      </PageHeader>
      {sp.deleted === "1" && <div className="mb-4"><Notice tone="success">Item deleted.</Notice></div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="space-y-4" aria-labelledby="items-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="items-heading" className="sr-only">Items</h2>
            <nav aria-label="Status" className="flex flex-wrap gap-2">
              {CONTENT_STATUSES.map((s) => (
                <Link
                  key={s}
                  href={`/admin/library?status=${s}`}
                  aria-current={s === tab ? "page" : undefined}
                  className={`rounded-full px-4 py-2 text-sm font-bold ${s === tab ? "bg-forest text-white" : "bg-white text-forest ring-1 ring-line"}`}
                >
                  {TAB_LABEL[s]} ({counts[s]})
                </Link>
              ))}
            </nav>
            <Link href="/admin/library/new" className="btn-primary">New item</Link>
          </div>

          {error ? (
            <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">Could not load the library. Refresh to retry.</p>
          ) : shown.length === 0 ? (
            <EmptyState title={`No ${TAB_LABEL[tab].toLowerCase()}`}>
              {tab === "published" ? "Publish an item to show it to learners." : "Nothing here yet."}
            </EmptyState>
          ) : (
            <ul className="card divide-y divide-line p-0 sm:p-0">
              {shown.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/library/${r.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-2 px-5 py-3" data-testid={`admin-resource-${r.title}`}>
                    <span className="min-w-0">
                      <span className="block font-bold text-forest">{r.title}</span>
                      <span className="text-sm text-muted">
                        {FORMAT_LABEL[r.format]} · {shelfName.get(r.shelf_id)} · {AUDIENCE_LABEL[r.audience]}
                        {r.author && <> · {r.author}</>}
                      </span>
                    </span>
                    <span className="flex gap-2">
                      {r.rights === "pending" && <span className="badge bg-terracotta-soft text-terracotta-ink">Rights not confirmed</span>}
                      <span className={`badge ${STATUS_BADGE[r.status]}`}>{TAB_LABEL[r.status].replace(/s$/, "")}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="card h-fit space-y-3" aria-labelledby="shelves-heading">
          <h2 id="shelves-heading" className="text-xl font-black text-forest">Shelves</h2>
          <ul className="divide-y divide-line">
            {shelves.map((s) => (
              <ShelfRow key={s.id} shelf={s} count={resources.filter((r) => r.shelf_id === s.id).length} />
            ))}
          </ul>
          <NewShelfForm />
        </aside>
      </div>
    </>
  );
}
