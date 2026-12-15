"use server";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { findOpenInvite } from "@/lib/invites.server";
import { hashInviteToken, isWellFormedInviteToken } from "@/lib/invite-token";
import { SetPasswordSchema } from "@/lib/validation";
import { ROLE_HOME } from "@/lib/roles";
import { applyRememberChoice } from "@/lib/remember.server";
import type { FormState } from "@/components/form-status";

const INVALID = "This invitation is invalid, expired, revoked or already used. Ask your admin for a new one.";

export async function acceptInvite(token: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isWellFormedInviteToken(token)) return { ok: false, message: INVALID };
  const parsed = SetPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your password." };

  const invite = await findOpenInvite(token);
  if (!invite) return { ok: false, message: INVALID };

  const admin = createAdminClient();
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: invite.email,
    password: parsed.data.password,
    email_confirm: true, // possession of the single-use invite link proves the address
    user_metadata: { display_name: invite.displayName },
  });
  if (createError || !created.user) {
    const exists = createError?.message?.toLowerCase().includes("already");
    return {
      ok: false,
      message: exists
        ? "An account with this email already exists. Sign in, or ask your admin to reactivate it."
        : "We could not create your account. Please try again.",
    };
  }

  // Consume the invite and create the membership atomically in the database.
  const { error: claimError } = await admin.rpc("claim_invite", {
    p_token_hash: hashInviteToken(token),
    p_user_id: created.user.id,
  });
  if (claimError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { ok: false, message: INVALID };
  }

  const until = await applyRememberChoice(formData.get("remember") === "on");
  const supabase = await createClient({ remember: until });
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: invite.email,
    password: parsed.data.password,
  });
  if (signInError) redirect(`/login/${invite.role}`);
  redirect(invite.role === "admin" ? "/mfa" : `${ROLE_HOME[invite.role]}?welcome=1`);
}
