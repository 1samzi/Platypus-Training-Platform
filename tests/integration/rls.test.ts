import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateInviteToken, hashInviteToken } from "@/lib/invite-token";
import { adminSession, anon, createMember, createOrg, service, signIn, uniq, type TestUser } from "./helpers";

let orgA: string;
let orgB: string;
let admin: { user: TestUser; client: SupabaseClient };
let rep: TestUser;
let repClient: SupabaseClient;
let tech: TestUser;
let otherOrgRep: TestUser;

beforeAll(async () => {
  orgA = await createOrg();
  orgB = await createOrg();
  admin = await adminSession(orgA);
  rep = await createMember(orgA, "sales");
  tech = await createMember(orgA, "tech");
  otherOrgRep = await createMember(orgB, "sales");
  repClient = await signIn(rep.email);
});

describe("learner isolation", () => {
  it("a rep can read only their own membership", async () => {
    const { data, error } = await repClient.from("memberships").select("id, email");
    expect(error).toBeNull();
    expect(data).toEqual([{ id: rep.membershipId, email: rep.email }]);
  });

  it("a rep cannot read another learner by direct id", async () => {
    const { data } = await repClient.from("memberships").select("id").eq("id", tech.membershipId);
    expect(data).toEqual([]);
  });

  it("a rep cannot read invites or the audit log", async () => {
    expect((await repClient.from("invites").select("id")).data).toEqual([]);
    expect((await repClient.from("audit_events").select("id")).data).toEqual([]);
  });

  it("a rep cannot promote themself by writing the table directly", async () => {
    const { error } = await repClient.from("memberships").update({ role: "admin" }).eq("id", rep.membershipId);
    expect(error?.code).toBe("42501");
    const { data } = await service().from("memberships").select("role").eq("id", rep.membershipId).single();
    expect(data?.role).toBe("sales");
  });

  it("a rep cannot use admin functions", async () => {
    const token = hashInviteToken(generateInviteToken());
    const invite = await repClient.rpc("create_invite", {
      p_email: "x@test.platypus.local", p_display_name: "X", p_role: "admin", p_cohort_id: null, p_token_hash: token,
    });
    expect(invite.error?.hint).toBe("forbidden");
    const role = await repClient.rpc("set_member_role", { p_membership_id: rep.membershipId, p_role: "admin" });
    expect(role.error?.hint).toBe("forbidden");
    const deact = await repClient.rpc("set_member_active", { p_membership_id: tech.membershipId, p_active: false });
    expect(deact.error?.hint).toBe("forbidden");
  });

  it("a rep cannot create cohorts", async () => {
    const { error } = await repClient.from("cohorts").insert({ org_id: orgA, label: uniq("c") });
    expect(error).not.toBeNull();
  });

  it("server-only functions are not callable by signed-in users", async () => {
    const claim = await repClient.rpc("claim_invite", { p_token_hash: "0".repeat(64), p_user_id: rep.id });
    expect(claim.error).not.toBeNull();
    const boot = await repClient.rpc("bootstrap_org", { p_name: "x", p_email: "x@y.z", p_display_name: "x", p_token_hash: "0".repeat(64) });
    expect(boot.error).not.toBeNull();
  });
});

describe("anonymous access", () => {
  it("sees nothing and cannot call functions", async () => {
    const a = anon();
    for (const t of ["organizations", "memberships", "cohorts", "cohort_members", "invites", "audit_events"]) {
      const { data } = await a.from(t).select("*");
      expect(data ?? []).toEqual([]);
    }
    expect((await a.rpc("claim_invite", { p_token_hash: "0".repeat(64), p_user_id: rep.id })).error).not.toBeNull();
    expect((await a.rpc("revoke_invite", { p_invite_id: rep.membershipId })).error).not.toBeNull();
  });
});

describe("admin MFA requirement", () => {
  it("an admin without a verified second factor gets learner-level access only", async () => {
    const weak = await createMember(orgA, "admin");
    const client = await signIn(weak.email); // aal1
    const { data } = await client.from("memberships").select("id");
    expect(data).toEqual([{ id: weak.membershipId }]);
    const { error } = await client.rpc("set_member_active", { p_membership_id: rep.membershipId, p_active: false });
    expect(error?.hint).toBe("forbidden");
  });

  it("an MFA-verified admin can read their organization but not another", async () => {
    const { data } = await admin.client.from("memberships").select("id, org_id");
    const ids = (data ?? []).map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining([rep.membershipId, tech.membershipId, admin.user.membershipId]));
    expect(ids).not.toContain(otherOrgRep.membershipId);
    expect((data ?? []).every((m) => m.org_id === orgA)).toBe(true);
  });

  it("an admin cannot act on another organization's member", async () => {
    const { error } = await admin.client.rpc("set_member_active", { p_membership_id: otherOrgRep.membershipId, p_active: false });
    expect(error?.hint).toBe("not_found");
  });
});

describe("admin guard rails", () => {
  it("an admin cannot change their own role or access", async () => {
    const role = await admin.client.rpc("set_member_role", { p_membership_id: admin.user.membershipId, p_role: "sales" });
    expect(role.error?.hint).toBe("self_change");
    const off = await admin.client.rpc("set_member_active", { p_membership_id: admin.user.membershipId, p_active: false });
    expect(off.error?.hint).toBe("self_change");
  });

  it("the last active admin cannot be removed", async () => {
    const solo = await createOrg();
    const only = await createMember(solo, "admin");
    const { error } = await service().from("memberships").update({ role: "sales" }).eq("id", only.membershipId);
    expect(error?.hint).toBe("last_admin");
  });

  it("role changes are audited", async () => {
    const t = await createMember(orgA, "tech");
    const { error } = await admin.client.rpc("set_member_role", { p_membership_id: t.membershipId, p_role: "sales" });
    expect(error).toBeNull();
    const { data } = await admin.client.from("audit_events").select("action, target_id").eq("target_id", t.membershipId);
    expect(data).toEqual([{ action: "member.role", target_id: t.membershipId }]);
  });

  it("the audit log is append-only even for the service role", async () => {
    const { error } = await service().from("audit_events").delete().eq("org_id", orgA);
    expect(error).not.toBeNull();
  });
});

describe("deactivation", () => {
  it("immediately removes data access and ends the learner's sessions", async () => {
    const victim = await createMember(orgA, "sales");
    const client = await signIn(victim.email);
    expect((await client.from("memberships").select("id")).data).toHaveLength(1);

    const { error } = await admin.client.rpc("set_member_active", { p_membership_id: victim.membershipId, p_active: false });
    expect(error).toBeNull();

    // Same, still-unexpired access token: RLS now returns nothing.
    expect((await client.from("memberships").select("id")).data).toEqual([]);
    // The auth server no longer recognises the session.
    const { data: userData } = await client.auth.getUser();
    expect(userData.user).toBeNull();
    // And the refresh token is gone.
    const { error: refreshError } = await client.auth.refreshSession();
    expect(refreshError).not.toBeNull();
  });
});

describe("invitations", () => {
  async function invite(email: string, role: "sales" | "tech" | "admin" = "sales") {
    const token = generateInviteToken();
    const { data, error } = await admin.client
      .rpc("create_invite", { p_email: email, p_display_name: "New Person", p_role: role, p_cohort_id: null, p_token_hash: hashInviteToken(token) })
      .single<{ id: string }>();
    expect(error).toBeNull();
    return { token, id: data!.id };
  }

  async function newAuthUser(email: string) {
    const { data, error } = await service().auth.admin.createUser({ email, password: "Test-password-123", email_confirm: true });
    if (error) throw error;
    return data.user!.id;
  }

  it("works once, then fails on reuse", async () => {
    const email = `${uniq("inv")}@test.platypus.local`;
    const { token } = await invite(email, "tech");
    const userId = await newAuthUser(email);
    const first = await service().rpc("claim_invite", { p_token_hash: hashInviteToken(token), p_user_id: userId }).single<{ role: string; email: string }>();
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({ role: "tech", email });
    const again = await service().rpc("claim_invite", { p_token_hash: hashInviteToken(token), p_user_id: userId });
    expect(again.error?.hint).toBe("invite_invalid");
  });

  it("a resent invitation invalidates the earlier link", async () => {
    const email = `${uniq("inv")}@test.platypus.local`;
    const old = await invite(email);
    await invite(email); // resend
    const userId = await newAuthUser(email);
    const res = await service().rpc("claim_invite", { p_token_hash: hashInviteToken(old.token), p_user_id: userId });
    expect(res.error?.hint).toBe("invite_invalid");
  });

  it("a revoked invitation fails", async () => {
    const email = `${uniq("inv")}@test.platypus.local`;
    const inv = await invite(email);
    expect((await admin.client.rpc("revoke_invite", { p_invite_id: inv.id })).error).toBeNull();
    const userId = await newAuthUser(email);
    const res = await service().rpc("claim_invite", { p_token_hash: hashInviteToken(inv.token), p_user_id: userId });
    expect(res.error?.hint).toBe("invite_invalid");
  });

  it("an expired invitation fails", async () => {
    const email = `${uniq("inv")}@test.platypus.local`;
    const token = generateInviteToken();
    const { error } = await service().from("invites").insert({
      org_id: orgA, email, display_name: "Late", role: "sales", token_hash: hashInviteToken(token),
      created_at: new Date(Date.now() - 10 * 86400_000).toISOString(),
      expires_at: new Date(Date.now() - 86400_000).toISOString(),
    });
    expect(error).toBeNull();
    const userId = await newAuthUser(email);
    const res = await service().rpc("claim_invite", { p_token_hash: hashInviteToken(token), p_user_id: userId });
    expect(res.error?.hint).toBe("invite_invalid");
  });

  it("cannot be claimed by an account with a different email", async () => {
    const email = `${uniq("inv")}@test.platypus.local`;
    const { token } = await invite(email);
    const otherId = await newAuthUser(`${uniq("other")}@test.platypus.local`);
    const res = await service().rpc("claim_invite", { p_token_hash: hashInviteToken(token), p_user_id: otherId });
    expect(res.error?.hint).toBe("invite_mismatch");
    // The failed claim rolled back: the invite is still open for the right person.
    const { data } = await service().from("invites").select("accepted_at").eq("token_hash", hashInviteToken(token)).single();
    expect(data?.accepted_at).toBeNull();
  });

  it("cannot invite someone who is already a member", async () => {
    const { error } = await admin.client.rpc("create_invite", {
      p_email: rep.email, p_display_name: "Dup", p_role: "sales", p_cohort_id: null, p_token_hash: hashInviteToken(generateInviteToken()),
    });
    expect(error?.hint).toBe("already_member");
  });
});
