import "server-only";
import { createClient } from "@/lib/supabase/server";
import { calgaryDate } from "@/lib/dates";
import type { QuizAttempt } from "@/lib/admin-insights";

export type PendingReview = { id: string; submitted_at: string; memberships: { display_name: string } | null; requirements: { lessons: { title: string } | null } | null };
export type Certified = { id: string; granted_at: string; memberships: { id: string; display_name: string } | null };
export type OpenInvite = { id: string; display_name: string; role: "sales" | "tech" | "admin"; expires_at: string };

/** Extra data for the dashboard panels. Everything goes through RLS: admins see their own org only. */
export async function loadInsights() {
  const supabase = await createClient();
  const today = calgaryDate();
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 13 * 86_400_000).toISOString().slice(0, 10);
  const [attempts, activity, reviews, certified, invites] = await Promise.all([
    supabase
      .from("attempts")
      .select("membership_id, requirement_id, passed, submitted_at, requirements(lesson_id, lessons(title), enrollments(course_versions(title)))")
      .order("submitted_at", { ascending: false })
      .limit(1000)
      .returns<{
        membership_id: string; requirement_id: string; passed: boolean; submitted_at: string;
        requirements: { lesson_id: string; lessons: { title: string } | null; enrollments: { course_versions: { title: string } | null } | null } | null;
      }[]>(),
    supabase.from("activity_days").select("membership_id, day").gte("day", from).returns<{ membership_id: string; day: string }[]>(),
    supabase
      .from("evidence")
      .select("id, submitted_at, memberships(display_name), requirements(lessons(title))")
      .eq("status", "pending")
      .order("submitted_at")
      .limit(5)
      .returns<PendingReview[]>(),
    supabase
      .from("clearances")
      .select("id, granted_at, memberships(id, display_name)")
      .is("revoked_at", null)
      .order("granted_at", { ascending: false })
      .limit(5)
      .returns<Certified[]>(),
    supabase
      .from("invites")
      .select("id, display_name, role, expires_at")
      .is("accepted_at", null)
      .is("revoked_at", null)
      .order("expires_at")
      .limit(5)
      .returns<OpenInvite[]>(),
  ]);
  const error = attempts.error || activity.error || reviews.error || certified.error || invites.error;
  if (error) console.error("dashboard insights", error.code, error.message);
  return {
    today,
    failed: Boolean(error),
    attempts: (attempts.data ?? []).map(
      (a): QuizAttempt => ({
        membership_id: a.membership_id,
        requirement_id: a.requirement_id,
        passed: a.passed,
        submitted_at: a.submitted_at,
        lesson_id: a.requirements?.lesson_id ?? a.requirement_id,
        lesson: a.requirements?.lessons?.title ?? "Lesson",
        course: a.requirements?.enrollments?.course_versions?.title ?? "Course",
      }),
    ),
    activity: activity.data ?? [],
    reviews: reviews.data ?? [],
    certified: certified.data ?? [],
    invites: invites.data ?? [],
  };
}
