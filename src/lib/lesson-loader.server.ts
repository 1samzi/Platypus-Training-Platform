import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { LessonData, PlaylistItem } from "@/components/lesson/lesson-view";
import type { QuizQuestion, AttemptSummary } from "@/components/lesson/quiz-panel";
import { lessonState } from "@/components/lesson-status";
import type { EvidenceItem } from "@/components/lesson/evidence-panel";
import type { ListedFile } from "@/components/files/file-list";

type FileCols = { id: string; filename: string; caption: string; mime: string; size_bytes: number; evidence_id: string | null };
const FILE_COLS = "id, filename, caption, mime, size_bytes, evidence_id";
const listed = (f: FileCols): ListedFile => ({ id: f.id, filename: f.filename, caption: f.caption, mime: f.mime, size: f.size_bytes });

/** Ready files for a lesson, as row-level security lets the signed-in person see them. */
async function loadLessonFiles(lessonId: string): Promise<ListedFile[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("files").select(FILE_COLS).eq("lesson_id", lessonId).eq("status", "ready").order("created_at").returns<FileCols[]>();
  return (data ?? []).map(listed);
}

const LESSON_COLS = "id, lineage_id, title, objective, minutes, body, video_url, require_ack, practice_prompt, require_practice, required, require_approval, rubric";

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
    .select("id, enrollment_id, lesson_id, acknowledged_at, practice_done_at, quiz_passed_at, approved_at, completed_at, position_seconds, enrollments!inner(course_version_id, course_versions(title, pass_mark))")
    .eq("id", requirementId)
    .maybeSingle<{
      id: string;
      enrollment_id: string;
      lesson_id: string;
      acknowledged_at: string | null;
      practice_done_at: string | null;
      quiz_passed_at: string | null;
      approved_at: string | null;
      completed_at: string | null;
      position_seconds: number;
      enrollments: { course_version_id: string; course_versions: { title: string; pass_mark: number } | null };
    }>();
  if (!req) return null;

  // Locked courses show what unlocks them instead of the content.
  const { data: locks } = await supabase.rpc("learner_locks");
  const lock = ((locks ?? []) as { enrollment_id: string; blocked_by: string[] }[]).find((l) => l.enrollment_id === req.enrollment_id);
  if (lock) return { locked: true as const, blockedBy: lock.blocked_by, courseTitle: req.enrollments.course_versions?.title ?? "Course" };

  const [lesson, questions, siblings, attempts, files, photoRows] = await Promise.all([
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
    loadLessonFiles(req.lesson_id),
    supabase.from("files").select(FILE_COLS).eq("requirement_id", req.id).eq("status", "ready").order("created_at").returns<FileCols[]>(),
  ]);
  const photos = photoRows.data ?? [];
  if (!lesson.data) return null;

  const { data: evidenceRows } = await supabase
    .from("evidence")
    .select("id, revision, body, status, submitted_at, reviews(comments)")
    .eq("requirement_id", req.id)
    .order("revision", { ascending: false })
    .returns<(Omit<EvidenceItem, "comments"> & { reviews: { comments: string }[] })[]>();
  const evidence: EvidenceItem[] = (evidenceRows ?? []).map(({ reviews, ...e }) => ({
    ...e,
    comments: reviews[0]?.comments || null,
    photos: photos.filter((p) => p.evidence_id === e.id).map(listed),
  }));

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
    locked: false as const,
    evidence,
    files,
    draftPhotos: photos.filter((p) => !p.evidence_id).map(listed),
    resumeAt: req.position_seconds,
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
      approved: !!req.approved_at,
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
  const [questions, siblings, files] = await Promise.all([
    loadQuestions(lesson.id),
    supabase.from("lessons").select("id, title, minutes").eq("course_version_id", lesson.course_version_id).order("position").order("id"),
    loadLessonFiles(lesson.id),
  ]);
  const list = siblings.data ?? [];
  const courseId = lesson.course_versions?.course_id ?? "";
  const idx = list.findIndex((s) => s.id === lesson.id);
  return {
    courseId,
    lesson,
    files,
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
