import Link from "next/link";
import { SubmitButton } from "@/components/submit-button";
import { toggleSaved } from "@/app/(app)/library/actions";
import { FORMAT_LABEL, type Resource } from "@/lib/library";

export function SaveButton({ id, saved, title }: { id: string; saved: boolean; title: string }) {
  return (
    <form action={toggleSaved.bind(null, id, !saved)}>
      <SubmitButton
        className={saved ? "btn-secondary btn-sm" : "btn-primary btn-sm"}
        pendingText={saved ? "Removing…" : "Saving…"}
      >
        <span aria-hidden="true">{saved ? "★" : "☆"}</span>
        <span>{saved ? "Saved" : "Save"}</span>
        <span className="sr-only"> {title}</span>
      </SubmitButton>
    </form>
  );
}

export function ResourceMeta({ r }: { r: Resource }) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
      <span className="badge bg-slate-soft text-slate-ink">{FORMAT_LABEL[r.format]}</span>
      {r.author && <span>{r.author}</span>}
      {r.minutes != null && <span>· {r.minutes} min</span>}
    </span>
  );
}

export function ResourceCard({ r, saved }: { r: Resource; saved: boolean }) {
  return (
    <li className="card flex flex-col gap-3 p-4 sm:p-5" data-testid={`resource-${r.title}`}>
      <Link href={`/library/${r.id}`} className="group space-y-2">
        <span className="block font-display text-lg leading-snug font-black text-forest group-hover:underline">
          {r.title}
        </span>
        <ResourceMeta r={r} />
        {(r.takeaway || r.purpose) && <span className="line-clamp-2 block text-muted">{r.takeaway || r.purpose}</span>}
      </Link>
      <div className="mt-auto flex items-center justify-between gap-2">
        <Link href={`/library/${r.id}`} className="font-bold text-forest underline underline-offset-4">
          Open<span className="sr-only"> {r.title}</span>
        </Link>
        <SaveButton id={r.id} saved={saved} title={r.title} />
      </div>
    </li>
  );
}
