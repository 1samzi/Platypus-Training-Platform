// Allowed file types and their checks. Shared by the browser (for early, friendly errors) and the
// server (the real check, on the stored bytes). Mirrors private.check_upload() in the database.

export const FILE_BUCKET = "academy-files";

export const PDF = "application/pdf";
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MATERIAL_TYPES = [PDF, ...IMAGE_TYPES] as const;
export type AllowedMime = (typeof MATERIAL_TYPES)[number];

export const MB = 1024 * 1024;
export const MAX_PDF = 10 * MB;
export const MAX_IMAGE = 5 * MB;
export const MAX_PHOTOS = 4;

export type FileKind = "lesson_material" | "evidence_photo";

export const ACCEPT: Record<FileKind, string> = {
  lesson_material: ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp",
  evidence_photo: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
};

export function maxBytes(mime: string) {
  return mime === PDF ? MAX_PDF : MAX_IMAGE;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${Math.round(n / 1024)} KB`;
  return `${(n / MB).toFixed(n < 10 * MB ? 1 : 0)} MB`;
}

/** The browser's claimed type, falling back to the extension (some phones send none). */
export function claimedMime(name: string, type: string): string {
  if (type) return type === "image/jpg" ? "image/jpeg" : type;
  const ext = name.toLowerCase().split(".").pop();
  return ({ pdf: PDF, jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as Record<string, string>)[ext ?? ""] ?? "";
}

/** A friendly reason the file cannot be uploaded, or null when it may be. */
export function precheck(kind: FileKind, file: { name: string; type: string; size: number }): string | null {
  const mime = claimedMime(file.name, file.type);
  const allowed: readonly string[] = kind === "evidence_photo" ? IMAGE_TYPES : MATERIAL_TYPES;
  if (!allowed.includes(mime)) {
    return kind === "evidence_photo" ? "Photos must be JPEG, PNG or WebP." : "Files must be PDF, JPEG, PNG or WebP.";
  }
  if (file.size < 1) return "That file is empty.";
  if (file.size > maxBytes(mime)) return `${mime === PDF ? "PDFs" : "Images"} must be under ${maxBytes(mime) / MB} MB.`;
  return null;
}

/** The real type from the file's first bytes, or null when it is none of the allowed types. */
export function sniffMime(bytes: Uint8Array): AllowedMime | null {
  const b = bytes;
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (b.length >= 5 && at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return PDF; // %PDF-
  if (b.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (b.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (b.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp"; // RIFF....WEBP
  return null;
}

// PDF features that can run code, open other programs or carry other files. Normal training
// documents (text, images, links) never need them, so a PDF that has any is refused.
const ACTIVE_PDF = /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData|GoToE)\b/;

/** Decodes #xx escapes in PDF names (/J#61vaScript is /JavaScript). */
function normalizePdfNames(text: string) {
  return text.replace(/\/([^\s/<>[\]()]*#[0-9A-Fa-f]{2}[^\s/<>[\]()]*)/g, (_, name: string) =>
    "/" + name.replace(/#([0-9A-Fa-f]{2})/g, (_m: string, h: string) => String.fromCharCode(parseInt(h, 16))),
  );
}

/**
 * Finds active content in a PDF, including inside compressed streams. `inflate` decompresses a
 * Flate stream (zlib) and should throw on bad data; it is injected so this file stays browser-safe.
 * Returns the feature found, or null.
 */
export function pdfActiveContent(bytes: Uint8Array, inflate: (data: Uint8Array) => Uint8Array): string | null {
  const latin1 = (u: Uint8Array) => {
    let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return s;
  };
  const text = latin1(bytes);
  const hit = normalizePdfNames(text).match(ACTIVE_PDF);
  if (hit) return hit[1]!;

  // Object streams (PDF 1.5+) hide dictionaries inside compressed data: inflate and look again.
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  let budget = 64 * MB;
  let count = 0;
  while ((m = re.exec(text)) && count < 5000 && budget > 0) {
    count++;
    const start = m.index + m[0].length;
    const end = text.indexOf("endstream", start);
    if (end < 0) break;
    try {
      const out = inflate(bytes.subarray(start, end));
      budget -= out.length;
      const inner = normalizePdfNames(latin1(out.subarray(0, Math.min(out.length, 4 * MB))));
      const h = inner.match(ACTIVE_PDF);
      if (h) return h[1]!;
    } catch {
      // Not Flate data (images and fonts use other filters): nothing to inspect.
    }
    re.lastIndex = end;
  }
  return null;
}
