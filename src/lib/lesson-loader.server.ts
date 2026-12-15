import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { LessonData, PlaylistItem } from "@/components/lesson/lesson-view";
import type { QuizQuestion, AttemptSummary } from "@/components/lesson/quiz-panel";
import { lessonState } from "@/components/lesson-status";

const LESSON_COLS = "id, lineage_id, title, objective, minutes, body, video_url, require_ack, practice_prompt, require_practice, required";

export async function loadQuestions(lessonId: string): Promise<QuizQuestion[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("questions").select("id, prompt, options, points").eq("lesson_id", lessonId).order("position");
  return (data ?? []) as QuizQuestion[];
}

/** Everything the learner lesson page needs. Returns null when the record is not theirs (404). */
export async function loadLearnerLesson(requirementId: string) {
  const supabase = await createClient();
  const { data: req } = await supabase
    .from("requirements")
    .select("id, enrollment_id, lesson_id, acknowledged_at, practice_done_at, quiz_passed_at, completed_at, enrollments!inner(course_version_id, course_versions(title, pass_mark))")
    .eq("id", requirementId)
    .maybeSingle<{
      id: string;
      enrollment_id: string;
      lesson_id: string;
      acknowledged_at: string | null;
      practice_done_at: string | null;
      quiz_passed_at: string | null;
      completed_at: string | null;
      enrollments: { course_version_id: string; course_versions: { title: string; pass_mark: number } | null };
    }>();
  if (!req) return null;

  const [lesson, questions, siblings, attempts] = await Promise.all([
    supabase.from("lessons").select(LESSON_COLS).eq("id", req.lesson_id).single<LessonData>(),
    loadQuestions(req.lesson_id),
    supabase
      .from("requirements")
      .select("id, position, completed_at, last_opened_at, acknowledged_at, quiz_passed_at, lessons(title, minutes)")
      .eq("enrollment_id", req.enrollment_id)
      .order("position")
      .returns<{ id: string; position: number; completed_at: string | null; last_opened_at: string | null; acknowledged_at: string | null; quiz_passed_at: string | null; lessons: { title: string; minutes: number } | null }[]>(),
    supabase
      .from("attempts")
      .select("id, score_points, max_points, passed, submitted_at")
      .eq("requirement_id", req.id)
      .order("submitted_at", { ascending: false })
      .returns<AttemptSummary[]>(),
  ]);
  if (!lesson.data) return null;

  const { data: note } = await supabase.from("notes").select("body").eq("lesson_lineage_id", lesson.data.lineage_id).maybeSingle();

  const list = siblings.data ?? [];
  const idx = list.findIndex((s) => s.id === req.id);
  const playlist: PlaylistItem[] = list.map((s) => ({
    href: `/lesson/${s.id}`,
    title: s.lessons?.title ?? "Lesson",
    minutes: s.lessons?.minutes ?? 0,
    state: lessonState(s),
    current: s.id === req.id,
  }));

  return {
    lesson: lesson.data,
    questions,
    courseTitle: req.enrollments.course_versions?.title ?? "Course",
    passMark: req.enrollments.course_versions?.pass_mark ?? 80,
    playlist,
    nextHref: idx >= 0 && idx < list.length - 1 ? `/lesson/${list[idx + 1]!.id}` : null,
    attempts: attempts.data ?? [],
    note: note?.body ?? "",
    initial: {
      acknowledged: !!req.acknowledged_at,
      practiceDone: !!req.practice_done_at,
      quizPassed: !!req.quiz_passed_at,
      completed: !!req.completed_at,
    },
  };
}

/** Admin preview of a lesson in any version of a course. */
export async function loadPreviewLesson(lessonId: string) {
  const supabase = await createClient();
  const { data: lesson } = await supabase
    .from("lessons")
    .select(`${LESSON_COLS}, course_version_id, course_versions(course_id, title, pass_mark)`)
    .eq("id", lessonId)
    .maybeSingle<LessonData & { course_version_id: string; course_versions: { course_id: string; title: string; pass_mark: number } | null }>();
  if (!lesson) return null;
  const [questions, siblings] = await Promise.all([
    loadQuestions(lesson.id),
    supabase.from("lessons").select("id, title, minutes").eq("course_version_id", lesson.course_version_id).order("position").order("id"),
  ]);
  const list = siblings.data ?? [];
  const courseId = lesson.course_versions?.course_id ?? "";
  const idx = list.findIndex((s) => s.id === lesson.id);
  return {
    courseId,
    lesson,
    questions,
    courseTitle: lesson.course_versions?.title ?? "Course",
    passMark: lesson.course_versions?.pass_mark ?? 80,
    playlist: list.map((s) => ({
      href: `/admin/courses/${courseId}/preview/${s.id}`,
      title: s.title,
      minutes: s.minutes,
      state: "not-started" as const,
      current: s.id === lesson.id,
    })),
    nextHref: idx >= 0 && idx < list.length - 1 ? `/admin/courses/${courseId}/preview/${list[idx + 1]!.id}` : null,
  };
}
