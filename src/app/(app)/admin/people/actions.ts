"use server";
import { revalidatePath } from "next/cache";
import { AuthorizationError, assertAdmin, type Member } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/server-env";
import { friendlyDbError } from "@/lib/db-errors";
import { generateInviteToken, hashInviteToken, INVITE_TTL_HOURS } from "@/lib/invite-token";
import { CohortSchema, InviteSchema, OptionalUuidSchema, RoleSchema, UuidSchema } from "@/lib/validation";

export type PeopleState = { ok: boolean; message: string; link?: string; expiresAt?: string } | null;

const FORBIDDEN: PeopleState = { ok: false, message: "You do not have permission to do that." };

async function withAdmin(fn: (admin: Member) => Promise<PeopleState>): Promise<PeopleState> {
  try {
    const admin = await assertAdmin();
    return await fn(admin);
  } catch (e) {
    if (e instanceof AuthorizationError) return FORBIDDEN;
    throw e;
  }
}

function inviteLink(token: string) {
  return `${serverEnv.appUrl}/invite/${token}`;
}

async function issueInvite(input: {
  email: string;
  displayName: string;
  role: string;
  cohortId: string | null;
}): Promise<PeopleState> {
  const supabase = await createClient();
  const token = generateInviteToken();
  const { data, error } = await supabase
    .rpc("create_invite", {
      p_email: input.email,
      p_display_name: input.displayName,
      p_role: input.role,
      p_cohort_id: input.cohortId,
      p_token_hash: hashInviteToken(token),
      p_ttl_hours: INVITE_TTL_HOURS,
    })
    .single<{ expires_at: string }>();
  if (error || !data) return { ok: false, message: friendlyDbError(error) };
  revalidatePath("/admin/people");
  return {
    ok: true,
    message: `Invitation ready for ${input.displayName}. Send them this link. It works once and replaces any earlier invitation.`,
    link: inviteLink(token),
    expiresAt: data.expires_at,
  };
}

export async function createInvite(_prev: PeopleState, formData: FormData): Promise<PeopleState> {
  return withAdmin(async () => {
    const parsed = InviteSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
    return issueInvite(parsed.data);
  });
}

export async function resendInvite(inviteId: string, _prev: PeopleState): Promise<PeopleState> {
  return withAdmin(async () => {
    if (!UuidSchema.safeParse(inviteId).success) return { ok: false, message: "Invalid invitation." };
    const supabase = await createClient();
    const { data: inv } = await supabase
      .from("invites")
      .select("email, display_name, role, cohort_id, accepted_at")
      .eq("id", inviteId)
      .maybeSingle();
    if (!inv || inv.accepted_at) return { ok: false, message: "That invitation is no longer open." };
    return issueInvite({ email: inv.email, displayName: inv.display_name, role: inv.role, cohortId: inv.cohort_id });
  });
}

export async function revokeInvite(inviteId: string, _prev: PeopleState): Promise<PeopleState> {
  return withAdmin(async () => {
    if (!UuidSchema.safeParse(inviteId).success) return { ok: false, message: "Invalid invitation." };
    const supabase = await createClient();
    const { error } = await supabase.rpc("revoke_invite", { p_invite_id: inviteId });
    if (error) return { ok: false, message: friendlyDbError(error) };
    revalidatePath("/admin/people");
    return { ok: true, message: "Invitation revoked. The link no longer works." };
  });
}

export async function setMemberActive(membershipId: string, active: boolean, _prev: PeopleState): Promise<PeopleState> {
  return withAdmin(async () => {
    if (!UuidSchema.safeParse(membershipId).success) return { ok: false, message: "Invalid member." };
    const supabase = await createClient();
    const { data: target } = await supabase
      .from("memberships")
      .select("user_id, display_name")
      .eq("id", membershipId)
      .maybeSingle();
    if (!target) return { ok: false, message: "That member could not be found." };

    // The database authorizes the change, ends sessions and audits it.
    const { error } = await supabase.rpc("set_member_active", { p_membership_id: membershipId, p_active: active });
    if (error) return { ok: false, message: friendlyDbError(error) };

    // Also block sign-in at the auth layer (refresh and new logins).
    const admin = createAdminClient();
    await admin.auth.admin.updateUserById(target.user_id, { ban_duration: active ? "none" : "876000h" });

    revalidatePath("/admin/people");
    revalidatePath("/admin");
    return {
      ok: true,
      message: active
        ? `${target.display_name} can sign in again.`
        : `${target.display_name} has been deactivated and signed out everywhere.`,
    };
  });
}

export async function setMemberRole(membershipId: string, _prev: PeopleState, formData: FormData): Promise<PeopleState> {
  return withAdmin(async () => {
    const role = RoleSchema.safeParse(formData.get("role"));
    if (!UuidSchema.safeParse(membershipId).success || !role.success) return { ok: false, message: "Choose a valid role." };
    const supabase = await createClient();
    const { error } = await supabase.rpc("set_member_role", { p_membership_id: membershipId, p_role: role.data });
    if (error) return { ok: false, message: friendlyDbError(error) };
    revalidatePath("/admin/people");
    return { ok: true, message: "Role updated." };
  });
}

export async function setMemberCohort(membershipId: string, _prev: PeopleState, formData: FormData): Promise<PeopleState> {
  return withAdmin(async () => {
    const cohort = OptionalUuidSchema.safeParse(formData.get("cohortId") ?? "");
    if (!UuidSchema.safeParse(membershipId).success || !cohort.success) return { ok: false, message: "Choose a valid cohort." };
    const supabase = await createClient();
    const { error } = await supabase.rpc("set_member_cohort", { p_membership_id: membershipId, p_cohort_id: cohort.data });
    if (error) return { ok: false, message: friendlyDbError(error) };
    revalidatePath("/admin/people");
    return { ok: true, message: "Cohort updated." };
  });
}

export async function createCohort(_prev: PeopleState, formData: FormData): Promise<PeopleState> {
  return withAdmin(async (me) => {
    const parsed = CohortSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
    const supabase = await createClient();
    const { error } = await supabase
      .from("cohorts")
      .insert({ org_id: me.org_id, label: parsed.data.label, start_date: parsed.data.startDate });
    if (error) {
      return { ok: false, message: error.code === "23505" ? "A cohort with that name already exists." : friendlyDbError(error) };
    }
    revalidatePath("/admin/people");
    return { ok: true, message: `Cohort “${parsed.data.label}” added.` };
  });
}


export async function revokeClearance(clearanceId: string, membershipId: string, _prev: PeopleState, formData: FormData): Promise<PeopleState> {
  try {
    await assertAdmin();
  } catch (e) {
    if (e instanceof AuthorizationError) return { ok: false, message: "You do not have permission to do that." };
    throw e;
  }
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { ok: false, message: "Give a reason." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_clearance", { p_clearance_id: clearanceId, p_reason: reason.slice(0, 1000) });
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidatePath(`/admin/people/${membershipId}`);
  revalidatePath("/admin");
  return { ok: true, message: "Clearance revoked." };
}
