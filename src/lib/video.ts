// Mirrors private.is_allowed_video() in the database (YouTube and Vimeo only).
const PATTERNS: { re: RegExp; embed: (m: RegExpMatchArray) => string }[] = [
  { re: /^https:\/\/(?:www\.)?youtube\.com\/watch\?v=([A-Za-z0-9_-]{6,20})(?:[&#].*)?$/i, embed: (m) => `https://www.youtube-nocookie.com/embed/${m[1]}` },
  { re: /^https:\/\/youtu\.be\/([A-Za-z0-9_-]{6,20})(?:[?#].*)?$/i, embed: (m) => `https://www.youtube-nocookie.com/embed/${m[1]}` },
  { re: /^https:\/\/(?:www\.)?youtube\.com\/embed\/([A-Za-z0-9_-]{6,20})$/i, embed: (m) => `https://www.youtube-nocookie.com/embed/${m[1]}` },
  { re: /^https:\/\/(?:www\.)?vimeo\.com\/([0-9]{5,12})$/i, embed: (m) => `https://player.vimeo.com/video/${m[1]}` },
  { re: /^https:\/\/player\.vimeo\.com\/video\/([0-9]{5,12})$/i, embed: (m) => `https://player.vimeo.com/video/${m[1]}` },
];

export function isAllowedVideoUrl(url: string): boolean {
  return PATTERNS.some((p) => p.re.test(url.trim()));
}

/** Embed URL for an allowed link, or null. */
export function toEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  for (const p of PATTERNS) {
    const m = url.trim().match(p.re);
    if (m) return p.embed(m);
  }
  return null;
}

export type VideoSource = { provider: "youtube" | "vimeo"; embed: string };

/** Provider and base embed URL for an allowed link, or null. */
export function videoSource(url: string | null | undefined): VideoSource | null {
  const embed = toEmbedUrl(url);
  if (!embed) return null;
  return { provider: embed.includes("vimeo") ? "vimeo" : "youtube", embed };
}

/** Player URL with in-app settings: no related videos from other channels, resume point, API on. */
export function playerUrl(src: VideoSource, origin: string, startSeconds: number) {
  const start = Math.max(0, Math.floor(startSeconds));
  if (src.provider === "youtube") {
    const q = new URLSearchParams({ enablejsapi: "1", rel: "0", playsinline: "1", modestbranding: "1", origin });
    if (start > 0) q.set("start", String(start));
    return `${src.embed}?${q}`;
  }
  return `${src.embed}?dnt=1&api=1${start > 0 ? `#t=${start}s` : ""}`;
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
