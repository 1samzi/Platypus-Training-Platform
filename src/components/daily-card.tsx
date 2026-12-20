import Link from "next/link";
import type { DailyCard as Card } from "@/lib/library";

/** Today's motivation. Renders nothing when there is no card (spec: hide gracefully). */
export function DailyCard({ card, dayLabel = "Today" }: { card: Card | null; dayLabel?: string }) {
  if (!card) return null;
  return (
    <section aria-labelledby="daily-heading" className="card space-y-4 border-pink-soft bg-white" data-testid="daily-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="daily-heading" className="text-sm font-bold tracking-[0.2em] text-muted uppercase">
          {dayLabel}{card.theme && <> · {card.theme}</>}
        </h2>
      </div>
      <blockquote className="font-display text-2xl leading-snug font-black text-forest sm:text-3xl">“{card.quote}”</blockquote>
      {card.action && (
        <p className="rounded-xl bg-pink-soft px-4 py-3 text-ink">
          <strong className="text-forest">Try today:</strong> {card.action}
        </p>
      )}
      {card.verse_reference && (
        <div className="space-y-1 border-t border-line pt-3" data-testid="daily-verse">
          {card.verse_text && <p className="text-lg text-ink italic">{card.verse_text}</p>}
          <p className="font-bold text-forest">
            {card.verse_reference}
            {card.translation && <span className="font-normal text-muted"> ({card.translation})</span>}
          </p>
          <p className="text-sm text-muted">
            Optional and private.{" "}
            <Link href="/settings#verses" className="font-bold text-forest underline underline-offset-4">Hide verses</Link>
          </p>
        </div>
      )}
    </section>
  );
}
