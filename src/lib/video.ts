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
