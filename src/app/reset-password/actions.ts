"use server";
import { redirect } from "next/navigation";
import { SetPasswordSchema as Schema } from "@/lib/validation";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/components/form-status";

export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = Schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your password." };

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?notice=link-expired");

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { ok: false, message: error.message.includes("different") ? "Choose a password you have not used here before." : "Could not update the password. Request a new link and try again." };
  }
  // End every session for this account, then ask for a fresh sign-in.
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login?notice=password-updated");
}
