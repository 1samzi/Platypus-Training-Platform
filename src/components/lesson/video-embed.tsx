"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clock, playerUrl, videoSource } from "@/lib/video";
import { saveVideoPosition } from "@/app/(app)/lesson/actions";

const LESSON_NOTE = "Watching does not complete the lesson; finish the steps below.";
const SAVE_EVERY = 15; // seconds of playback between saves
const noop = () => () => {};

// YouTube error codes: 100 removed or private, 101/150/153 embedding turned off by the owner.
function errorText(code: number) {
  if (code === 100) return "This video is private or was removed. Tell your admin.";
  if (code === 101 || code === 150 || code === 153) return "This video’s owner does not allow it to play inside other sites. Your admin needs to turn on “Allow embedding” for it on YouTube.";
  return "This video could not play. Try again later, or tell your admin.";
}

/**
 * Plays an unlisted YouTube (or Vimeo) video inside the page. For a lesson it remembers where the
 * learner stopped and offers to resume there; watching never counts as completion.
 */
export function VideoEmbed(props: { url: string; title: string; note?: string; requirementId?: string | null; resumeAt?: number }) {
  const { url, title, note = LESSON_NOTE, requirementId } = props;
  const source = videoSource(url);
  const frame = useRef<HTMLIFrameElement>(null);
  const [start, setStart] = useState(() => (props.resumeAt && props.resumeAt > 5 ? props.resumeAt : 0));
  const [error, setError] = useState<string | null>(source ? null : "This video link is not supported.");
  const saved = useRef(start);
  const current = useRef(start);

  // The player needs this page's origin, which only exists in the browser.
  const origin = useSyncExternalStore(noop, () => window.location.origin, () => null);
  const src = source && origin ? playerUrl(source, origin, start) : null;

  useEffect(() => {
    if (!source) return;
    const save = (force = false) => {
      if (!requirementId) return;
      const t = Math.floor(current.current);
      if (force ? Math.abs(t - saved.current) < 2 : Math.abs(t - saved.current) < SAVE_EVERY) return;
      saved.current = t;
      void saveVideoPosition(requirementId, t);
    };
    const post = (msg: unknown) => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), "*");

    function onMessage(e: MessageEvent) {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== "string") return;
      let data: { event?: string; info?: unknown; data?: { seconds?: number } };
      try {
        data = JSON.parse(e.data);
      } catch {
        return;
      }
      if (source!.provider === "youtube") {
        if (data.event === "onError") setError(errorText(Number(data.info)));
        const info = data.info as { currentTime?: number; playerState?: number } | undefined;
        if (data.event === "infoDelivery" && info && typeof info === "object") {
          if (typeof info.currentTime === "number") current.current = info.currentTime;
          if (info.playerState === 2 || info.playerState === 0) save(true); // paused or ended
          else save();
        }
      } else {
        if (data.event === "ready") ["timeupdate", "pause", "ended", "error"].forEach((v) => post({ method: "addEventListener", value: v }));
        if (data.event === "timeupdate" && typeof data.data?.seconds === "number") {
          current.current = data.data.seconds;
          save();
        }
        if (data.event === "pause" || data.event === "ended") save(true);
        if (data.event === "error") setError("This video could not play. Tell your admin.");
      }
    }

    function onLoad() {
      if (source!.provider === "youtube") {
        // Ask the player to report its time and errors (YouTube's iframe message protocol).
        post({ event: "listening", id: 1, channel: "widget" });
        post({ event: "command", func: "addEventListener", args: ["onError"], id: 1, channel: "widget" });
        post({ event: "command", func: "addEventListener", args: ["onStateChange"], id: 1, channel: "widget" });
      }
    }

    const flush = () => save(true);
    const el = frame.current;
    window.addEventListener("message", onMessage);
    window.addEventListener("pagehide", flush);
    el?.addEventListener("load", onLoad);
    return () => {
      flush();
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pagehide", flush);
      el?.removeEventListener("load", onLoad);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- source is derived from url
  }, [url, requirementId, src]);

  return (
    <figure className="space-y-2">
      {error ? (
        <div role="alert" className="flex aspect-video flex-col items-center justify-center gap-3 rounded-2xl bg-forest p-6 text-center text-white">
          <p className="text-lg font-bold">Video unavailable</p>
          <p className="max-w-md">{error}</p>
        </div>
      ) : (
        <div className="relative aspect-video overflow-hidden rounded-2xl bg-forest">
          {src && (
            <iframe
              ref={frame}
              key={src}
              src={src}
              title={`Video: ${title}`}
              className="absolute inset-0 h-full w-full"
              allow="encrypted-media; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation"
            />
          )}
        </div>
      )}
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        {!error && start > 0 && requirementId && (
          <span>
            Resuming at {clock(start)}.{" "}
            <button type="button" className="font-bold text-forest underline underline-offset-4" onClick={() => { saved.current = 0; current.current = 0; setStart(0); }}>
              Start from the beginning
            </button>
          </span>
        )}
        <span>{note}</span>
      </figcaption>
    </figure>
  );
}
