import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { rememberUntil, REMEMBER_COOKIE, sessionIsTooOld } from "@/lib/session-persistence";
import { createClient } from "@/lib/supabase/server";
import { ROLE_HOME, isRole, type Role } from "@/lib/roles";

export type Member = {
  id: string;
  org_id: string;
  email: string;
  display_name: string;
  role: Role;
};

export type Session = {
  userId: string;
  member: Member | null;
  /** Current authenticator assurance level of this session. */
  aal: "aal1" | "aal2" | null;
  /** True when the user has a verified MFA factor. */
  hasMfaFactor: boolean;
  /** Session is older than allowed (30 days remembered, 12 hours otherwise). */
  expired: boolean;
};

/**
 * Verifies the session with the auth server (so deleted sessions are rejected)
 * and loads the ACTIVE membership through RLS. Deduplicated per request.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData?.user;
  if (!user) return null;

  const { data: startedAt } = await supabase.rpc("my_session_started_at");
  if (!startedAt) return null; // session no longer exists
  const remembered = rememberUntil((await cookies()).get(REMEMBER_COOKIE)?.value) !== null;
  const expired = sessionIsTooOld(new Date(startedAt as string), remembered);

  const { data: row } = await supabase
    .from("memberships")
    .select("id, org_id, email, display_name, role")
    .eq("user_id", user.id)
    .maybeSingle();

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const member = row && isRole(row.role) ? (row as Member) : null;
  return {
    userId: user.id,
    member,
    aal: (aalData?.currentLevel as Session["aal"]) ?? null,
    hasMfaFactor: aalData?.nextLevel === "aal2",
    expired,
  };
});

/** Any signed-in, active member. Inactive or orphaned accounts are signed out. */
export async function requireMember(): Promise<Member & { aal: Session["aal"] }> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.expired) redirect("/auth/signout?reason=expired");
  if (!session.member) redirect("/auth/signout?reason=inactive");
  if (session.member.role === "admin" && session.aal !== "aal2") redirect("/mfa");
  return { ...session.member, aal: session.aal };
}

/**
 * Page guard for a role area. Learners who wander into the other learner area are
 * sent to their own home; non-admins are refused admin pages with a 403.
 */
export async function requireRole(role: Role): Promise<Member> {
  const member = await requireMember();
  if (member.role === role) return member;
  if (role === "admin") forbidden();
  redirect(ROLE_HOME[member.role]);
}

/** Learner-only pages (sales or tech). */
export async function requireLearner(): Promise<Member> {
  const member = await requireMember();
  if (member.role === "admin") redirect(ROLE_HOME.admin);
  return member;
}

export class AuthorizationError extends Error {}

/**
 * Guard for server actions: returns the admin member or throws. The database
 * re-checks admin + MFA on every RPC, so this is defence in depth.
 */
export async function assertAdmin(): Promise<Member> {
  const session = await getSession();
  if (!session?.member || session.expired || session.member.role !== "admin" || session.aal !== "aal2") {
    throw new AuthorizationError("forbidden");
  }
  return session.member;
}
