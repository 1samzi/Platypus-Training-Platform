import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashInviteToken, isWellFormedInviteToken } from "@/lib/invite-token";
import type { Role } from "@/lib/roles";

export type OpenInvite = { email: string; displayName: string; role: Role; expiresAt: string };

/** Looks up an OPEN invite by raw token. Returns null for unknown, used, revoked or expired. */
export async function findOpenInvite(token: unknown): Promise<OpenInvite | null> {
  if (!isWellFormedInviteToken(token)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("invites")
    .select("email, display_name, role, expires_at, accepted_at, revoked_at")
    .eq("token_hash", hashInviteToken(token))
    .maybeSingle();
  if (!data || data.accepted_at || data.revoked_at || new Date(data.expires_at) <= new Date()) return null;
  return { email: data.email, displayName: data.display_name, role: data.role, expiresAt: data.expires_at };
}
