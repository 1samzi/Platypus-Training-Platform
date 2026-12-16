import "server-only";
import { createClient } from "@/lib/supabase/server";
import { buildReport, type ReportEnrollment } from "@/lib/report";

/** Loads everything the admin report needs through RLS (admins see their own org only). */
export async function loadReport() {
  const supabase = await createClient();
  const [members, enrollments, attempts, evidence, clearances, locks, cohorts] = await Promise.all([
    supabase
      .from("memberships")
      .select("id, display_name, email, role, cohort_members(cohorts(label))")
      .eq("active", true)
      .in("role", ["sales", "tech"])
      .order("display_name")
      .returns<{ id: string; display_name: string; email: string; role: "sales" | "tech"; cohort_members: { cohorts: { label: string } | null }[] }[]>(),
    supabase
      .from("enrollments")
      .select("id, membership_id, required, assigned_at, due_at, completed_at, course_versions(title), requirements(id, position, required, completed_at, last_opened_at, lessons(title))")
      .returns<{
        id: string; membership_id: string; required: boolean; assigned_at: string; due_at: string | null; completed_at: string | null;
        course_versions: { title: string } | null;
        requirements: { id: string; position: number; required: boolean; completed_at: string | null; last_opened_at: string | null; lessons: { title: string } | null }[];
      }[]>(),
    supabase.from("attempts").select("membership_id, submitted_at"),
    supabase.from("evidence").select("membership_id, requirement_id, status, revision, submitted_at"),
    supabase.from("clearances").select("membership_id").is("revoked_at", null),
    supabase.rpc("learner_locks"),
    supabase.from("cohorts").select("label").order("label"),
  ]);
  const failed = members.error || enrollments.error || attempts.error || evidence.error || clearances.error;

  const rows = buildReport({
    members: (members.data ?? []).map((m) => ({ id: m.id, name: m.display_name, email: m.email, role: m.role, cohort: m.cohort_members[0]?.cohorts?.label ?? null })),
    enrollments: (enrollments.data ?? []).map(
      (e): ReportEnrollment => ({
        ...e,
        course_title: e.course_versions?.title ?? "Course",
        requirements: e.requirements.map((r) => ({ ...r, title: r.lessons?.title ?? "Lesson" })),
      }),
    ),
    attempts: attempts.data ?? [],
    evidence: (evidence.data ?? []) as never,
    clearedMemberIds: new Set((clearances.data ?? []).map((c) => c.membership_id)),
    lockedEnrollmentIds: new Set(((locks.data ?? []) as { enrollment_id: string }[]).map((l) => l.enrollment_id)),
  });
  const openEvidence = (evidence.data ?? []).filter((e) => e.status === "pending").length;
  return { rows, openEvidence, cohorts: (cohorts.data ?? []).map((c) => c.label as string), failed: Boolean(failed) };
}
