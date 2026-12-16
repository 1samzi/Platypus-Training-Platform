import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { EnrollmentLite } from "@/lib/progress";

export type MyRequirement = EnrollmentLite["requirements"][number] & {
  acknowledged_at: string | null;
  practice_done_at: string | null;
  quiz_passed_at: string | null;
  approved_at: string | null;
  lessons: { id: string; title: string; minutes: number; require_approval: boolean } | null;
};

export type MyEnrollment = Omit<EnrollmentLite, "requirements"> & {
  course_id: string;
  required: boolean;
  course_versions: { title: string; number: number; description: string } | null;
  requirements: MyRequirement[];
};

export type MyPath = {
  id: string;
  due_at: string | null;
  completed_at: string | null;
  path_versions: { title: string; description: string; grants_clearance: boolean } | null;
  path_enrollment_items: { enrollment_id: string; path_items: { position: number; required: boolean } | null }[];
};

export type EvidenceState = { status: "pending" | "approved" | "changes_requested"; revision: number; comments: string | null };

const SELECT =
  "id, course_id, required, assigned_at, due_at, completed_at, course_versions(title, number, description), " +
  "requirements(id, position, required, completed_at, last_opened_at, acknowledged_at, practice_done_at, quiz_passed_at, approved_at, lessons(id, title, minutes, require_approval))";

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

/** Locked course enrollments → titles of the courses that must be finished first. */
export async function getMyLocks(): Promise<Map<string, string[]>> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("learner_locks");
  return new Map(((data ?? []) as { enrollment_id: string; blocked_by: string[] }[]).map((l) => [l.enrollment_id, l.blocked_by]));
}

export async function getMyPaths(membershipId: string): Promise<MyPath[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("path_enrollments")
    .select("id, due_at, completed_at, path_versions(title, description, grants_clearance), path_enrollment_items(enrollment_id, path_items(position, required))")
    .eq("membership_id", membershipId)
    .order("assigned_at")
    .returns<MyPath[]>();
  return data ?? [];
}

/** Latest evidence per requirement, with the reviewer's comments. */
export async function getMyEvidence(membershipId: string): Promise<Map<string, EvidenceState>> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("evidence")
    .select("requirement_id, revision, status, reviews(comments)")
    .eq("membership_id", membershipId)
    .order("revision", { ascending: false })
    .returns<{ requirement_id: string; revision: number; status: EvidenceState["status"]; reviews: { comments: string }[] }[]>();
  const map = new Map<string, EvidenceState>();
  for (const e of data ?? []) {
    if (!map.has(e.requirement_id)) map.set(e.requirement_id, { status: e.status, revision: e.revision, comments: e.reviews[0]?.comments ?? null });
  }
  return map;
}

export async function getMyClearances(membershipId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("clearances")
    .select("id, granted_at, revoked_at, path_enrollment_id")
    .eq("membership_id", membershipId);
  return data ?? [];
}

/** Lookup of requirement id → lesson title across assignments. */
export function lessonTitles(enrollments: MyEnrollment[]) {
  return new Map(enrollments.flatMap((e) => e.requirements.map((r) => [r.id, { title: r.lessons?.title ?? "Lesson", minutes: r.lessons?.minutes ?? 0, course: e.course_versions?.title ?? "" }] as const)));
}

export function lockMessage(blockedBy: string[]) {
  return `Locked: finish ${blockedBy.map((t) => `“${t}”`).join(" and ")} to unlock.`;
}
