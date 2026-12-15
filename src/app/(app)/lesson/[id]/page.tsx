import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireLearner } from "@/lib/auth";
import { loadLearnerLesson } from "@/lib/lesson-loader.server";
import { LessonView } from "@/components/lesson/lesson-view";
import { UuidSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Lesson" };

export default async function LessonPage({ params }: PageProps<"/lesson/[id]">) {
  await requireLearner();
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) notFound();
  const data = await loadLearnerLesson(id);
  if (!data) notFound();
  return (
    <LessonView
      key={id}
      mode="learner"
      requirementId={id}
      backHref="/training"
      {...data}
    />
  );
}
