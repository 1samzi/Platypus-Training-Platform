import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { EnrollmentLite } from "@/lib/progress";

export type MyRequirement = EnrollmentLite["requirements"][number] & {
  acknowledged_at: string | null;
  practice_done_at: string | null;
  quiz_passed_at: string | null;
  lessons: { id: string; title: string; minutes: number } | null;
};

export type MyEnrollment = Omit<EnrollmentLite, "requirements"> & {
  course_id: string;
  course_versions: { title: string; number: number; description: string } | null;
  requirements: MyRequirement[];
};

const SELECT =
  "id, course_id, assigned_at, due_at, completed_at, course_versions(title, number, description), " +
  "requirements(id, position, required, completed_at, last_opened_at, acknowledged_at, practice_done_at, quiz_passed_at, lessons(id, title, minutes))";

/** The signed-in learner's assignments (RLS limits rows to their own). */
export async function getMyEnrollments(membershipId: string): Promise<{ data: MyEnrollment[]; error: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("enrollments")
    .select(SELECT)
    .eq("membership_id", membershipId)
    .order("assigned_at")
    .returns<MyEnrollment[]>();
  const rows = (data ?? []).map((e) => ({ ...e, requirements: [...e.requirements].sort((a, b) => a.position - b.position) }));
  return { data: rows, error: Boolean(error) };
}

/** Lookup of requirement id → lesson title across assignments. */
export function lessonTitles(enrollments: MyEnrollment[]) {
  return new Map(enrollments.flatMap((e) => e.requirements.map((r) => [r.id, { title: r.lessons?.title ?? "Lesson", minutes: r.lessons?.minutes ?? 0, course: e.course_versions?.title ?? "" }] as const)));
}
