import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { loadPreviewLesson } from "@/lib/lesson-loader.server";
import { LessonView } from "@/components/lesson/lesson-view";
import { UuidSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Preview lesson" };

export default async function PreviewLesson({ params }: PageProps<"/admin/courses/[courseId]/preview/[lessonId]">) {
  await requireRole("admin");
  const { courseId, lessonId } = await params;
  if (!UuidSchema.safeParse(lessonId).success) notFound();
  const data = await loadPreviewLesson(lessonId);
  if (!data || data.courseId !== courseId) notFound();
  return (
    <LessonView
      key={lessonId}
      mode="preview"
      requirementId={null}
      backHref={`/admin/courses/${courseId}?lesson=${lessonId}`}
      lesson={data.lesson}
      questions={data.questions}
      passMark={data.passMark}
      courseTitle={data.courseTitle}
      playlist={data.playlist}
      nextHref={data.nextHref}
      initial={{ acknowledged: false, practiceDone: false, quizPassed: false, approved: false, completed: false }}
      evidence={[]}
      attempts={[]}
      note=""
    />
  );
}
