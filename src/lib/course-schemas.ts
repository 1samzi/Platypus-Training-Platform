import { z } from "zod";
import { isAllowedVideoUrl } from "@/lib/video";

export const LessonFieldsSchema = z
  .object({
    title: z.string().trim().min(1, "Give the lesson a title.").max(120),
    objective: z.string().max(500, "Keep the goal under 500 characters."),
    minutes: z.coerce.number().int().min(1, "Minutes must be at least 1.").max(240),
    body: z.string().max(50000),
    video_url: z
      .string()
      .trim()
      .refine((v) => v === "" || isAllowedVideoUrl(v), "Use a YouTube or Vimeo link (https)."),
    require_ack: z.boolean(),
    practice_prompt: z.string().max(2000),
    require_practice: z.boolean(),
    required: z.boolean(),
    require_approval: z.boolean(),
    rubric: z
      .array(z.object({ id: z.string().min(1).max(64), text: z.string().trim().min(1, "Checklist items can’t be empty.").max(300) }))
      .max(20, "Up to 20 checklist items."),
  })
  .refine((v) => !v.require_practice || v.practice_prompt.trim().length > 0, {
    message: "Write the practice prompt, or make practice optional.",
    path: ["practice_prompt"],
  });

export const QuestionSchema = z
  .object({
    prompt: z.string().trim().min(1, "Every question needs a prompt.").max(1000),
    points: z.coerce.number().int().min(1).max(10),
    options: z
      .array(z.object({ id: z.string().min(1).max(64), text: z.string().trim().min(1, "Options can’t be empty.").max(300) }))
      .min(2, "Give each question at least two options.")
      .max(6),
    correct_option_id: z.string().min(1, "Mark the correct option for every question."),
    explanation: z.string().max(2000),
  })
  .refine((q) => q.options.some((o) => o.id === q.correct_option_id), {
    message: "Mark the correct option for every question.",
  })
  .refine((q) => new Set(q.options.map((o) => o.id)).size === q.options.length, { message: "Duplicate options." });

export const LessonPayloadSchema = z.object({
  fields: LessonFieldsSchema,
  questions: z.array(QuestionSchema).max(20, "Up to 20 questions per lesson."),
});

export type LessonFields = z.infer<typeof LessonFieldsSchema>;
export type QuestionInput = z.infer<typeof QuestionSchema>;
