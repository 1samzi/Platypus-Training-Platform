import { z } from "zod";
import { AUDIENCES, CONTENT_STATUSES, FORMATS, RIGHTS } from "@/lib/library";
import { isAllowedVideoUrl } from "@/lib/video";

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const optionalInt = (min: number, max: number, msg: string) =>
  z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().int(msg).min(min, msg).max(max, msg).nullable(),
  );

export const ResourceInput = z
  .object({
    title: z.string().trim().min(1, "Give it a title.").max(160, "Keep the title under 160 characters."),
    shelf_id: z.string().uuid("Choose a shelf."),
    format: z.enum(FORMATS),
    author: text(120),
    url: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v),
      z.string().max(2000).regex(/^https:\/\/\S+$/, "Links must start with https://").nullable(),
    ),
    minutes: optionalInt(1, 600, "Length is whole minutes, 1 to 600."),
    audience: z.enum(AUDIENCES),
    takeaway: text(2000),
    exercise: text(500),
    purpose: text(500),
    next_action: text(300),
    rights: z.enum(RIGHTS),
    source: text(300),
    status: z.enum(CONTENT_STATUSES),
  })
  .superRefine((v, ctx) => {
    if (v.format === "video" && v.url && !isAllowedVideoUrl(v.url)) {
      ctx.addIssue({ code: "custom", path: ["url"], message: "Videos must be a YouTube or Vimeo link." });
    }
    if (v.status === "published" && v.rights === "pending") {
      ctx.addIssue({ code: "custom", path: ["rights"], message: "Confirm the rights before publishing." });
    }
  });
export type ResourceInput = z.infer<typeof ResourceInput>;

export const DailyInput = z
  .object({
    local_date: z.preprocess(
      (v) => (v === "" || v == null ? null : v),
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.").nullable(),
    ),
    position: optionalInt(0, 10000, "Order is a whole number.").transform((v) => v ?? 0),
    theme: text(60),
    quote: z.string().trim().min(1, "Write the quote.").max(300, "Keep the quote under 300 characters."),
    action: text(300),
    verse_reference: text(80),
    verse_text: text(1000),
    translation: text(40),
    verse_source: text(300),
    verse_permission: z.enum(["none", "pending", "granted"]),
    audience: z.enum(AUDIENCES),
    status: z.enum(CONTENT_STATUSES),
  })
  .superRefine((v, ctx) => {
    if (v.verse_text && !v.verse_reference) {
      ctx.addIssue({ code: "custom", path: ["verse_reference"], message: "Add the reference for the verse text." });
    }
    if (v.verse_text && !v.translation) {
      ctx.addIssue({ code: "custom", path: ["translation"], message: "Say which translation the text is from." });
    }
  });
export type DailyInput = z.infer<typeof DailyInput>;

export function formObject(formData: FormData, keys: readonly string[]) {
  return Object.fromEntries(keys.map((k) => [k, formData.get(k) ?? ""]));
}
