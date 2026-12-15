"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isRole, landingFor, type Role } from "@/lib/roles";
import type { FormState } from "@/components/form-status";
import { serverEnv } from "@/lib/server-env";
import { applyRememberChoice } from "@/lib/remember.server";

const SignInSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
  entrance: z.string(),
  next: z.string().optional(),
});

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = SignInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Enter your email and password." };
  const { email, password, entrance, next } = parsed.data;

  const until = await applyRememberChoice(formData.get("remember") === "on");
  const supabase = await createClient({ remember: until });
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { ok: false, message: "Email or password is incorrect." };
  }

  // Only the stored role controls access; the entrance chosen is just a hint.
  const { data: member } = await supabase
    .from("memberships")
    .select("role")
    .eq("user_id", data.user.id)
    .maybeSingle();

  if (!member || !isRole(member.role)) {
    await supabase.auth.signOut({ scope: "local" });
    return { ok: false, message: "This account is not active. Contact your Platypus admin." };
  }

  const role: Role = member.role;
  if (role === "admin") {
    redirect(`/mfa${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  }
  const target = landingFor(role, next);
  const mistaken = isRole(entrance) && entrance !== role;
  redirect(mistaken ? `${target}${target.includes("?") ? "&" : "?"}entrance=${entrance}` : target);
}

const ForgotSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = ForgotSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  const supabase = await createClient();
  // Same response whether or not the account exists (no account enumeration).
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${serverEnv.appUrl}/auth/confirm?next=/reset-password`,
  });
  redirect("/login?notice=reset-sent");
}

