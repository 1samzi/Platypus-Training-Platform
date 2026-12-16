import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireLearner } from "@/lib/auth";
import { getMySaved, getResource } from "@/lib/library.server";
import { isAllowedVideoUrl } from "@/lib/video";
import { RIGHTS_LABEL } from "@/lib/library";
import { VideoEmbed } from "@/components/lesson/video-embed";
import { ResourceMeta, SaveButton } from "@/components/library/resource-bits";

export const metadata: Metadata = { title: "Library" };

export default async function ResourcePage({ params }: PageProps<"/library/[id]">) {
  await requireLearner();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  // RLS hides drafts and items for other roles: those are a plain 404.
  const [r, saved] = await Promise.all([getResource(id), getMySaved()]);
  if (!r || r.status !== "published") notFound();
  const isVideo = r.format === "video" && r.url && isAllowedVideoUrl(r.url);

  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <Link href="/library" className="text-sm font-bold text-forest underline underline-offset-4">← Library</Link>
      <header className="space-y-3">
        <h1 className="text-4xl leading-tight font-black text-forest sm:text-5xl">{r.title}</h1>
        <ResourceMeta r={r} />
        <SaveButton id={r.id} saved={saved.has(r.id)} title={r.title} />
      </header>

      {isVideo && <VideoEmbed url={r.url!} title={r.title} note="Optional viewing. It does not count toward training." />}

      <dl className="card space-y-5">
        {r.author && (
          <div>
            <dt className="text-sm font-bold tracking-wide text-muted uppercase">{r.format === "video" ? "Speaker" : "Author"}</dt>
            <dd className="text-lg">{r.author}</dd>
          </div>
        )}
        {r.purpose && (
          <div>
            <dt className="text-sm font-bold tracking-wide text-muted uppercase">Why watch</dt>
            <dd className="text-lg">{r.purpose}</dd>
          </div>
        )}
        {r.takeaway && (
          <div>
            <dt className="text-sm font-bold tracking-wide text-muted uppercase">Takeaway</dt>
            <dd className="text-lg whitespace-pre-line">{r.takeaway}</dd>
          </div>
        )}
        {r.exercise && (
          <div className="rounded-xl bg-pink-soft p-4">
            <dt className="text-sm font-bold tracking-wide text-forest uppercase">Practice</dt>
            <dd className="text-lg text-ink">{r.exercise}</dd>
          </div>
        )}
        {r.next_action && (
          <div>
            <dt className="text-sm font-bold tracking-wide text-muted uppercase">Next action</dt>
            <dd className="text-lg">{r.next_action}</dd>
          </div>
        )}
        {r.minutes != null && (
          <div>
            <dt className="text-sm font-bold tracking-wide text-muted uppercase">Length</dt>
            <dd className="text-lg">{r.minutes} minutes</dd>
          </div>
        )}
      </dl>

      {r.url && !isVideo && (
        <p>
          <a href={r.url} target="_blank" rel="noopener noreferrer" className="btn-secondary">
            Open the {r.format === "book" ? "official page" : "link"}<span className="sr-only"> (opens in a new tab)</span> ↗
          </a>
        </p>
      )}
      <p className="text-sm text-muted">
        {RIGHTS_LABEL[r.rights]}
        {r.source && <> · Source: {r.source}</>}. Optional reading never changes your training progress.
      </p>
    </article>
  );
}
