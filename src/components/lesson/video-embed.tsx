import { toEmbedUrl } from "@/lib/video";

const LESSON_NOTE = "Watching is not tracked; complete the steps below to finish the lesson.";

export function VideoEmbed({ url, title, note = LESSON_NOTE }: { url: string; title: string; note?: string }) {
  const embed = toEmbedUrl(url);
  return (
    <figure className="space-y-2">
      {embed ? (
        <div className="relative aspect-video overflow-hidden rounded-2xl bg-forest">
          <iframe
            src={embed}
            title={`Video: ${title}`}
            className="absolute inset-0 h-full w-full"
            allow="encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          />
        </div>
      ) : null}
      <figcaption className="text-sm text-muted">
        Video not playing?{" "}
        <a href={url} target="_blank" rel="noopener noreferrer" className="font-bold text-forest underline underline-offset-4">
          Open it in a new tab
        </a>
        . {note}
      </figcaption>
    </figure>
  );
}
