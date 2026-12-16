"use server";
import { revalidatePath } from "next/cache";
import { requireLearner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/components/form-status";

/** Private verse preference. It has no effect on training (spec). */
export async function saveVersePreference(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireLearner();
  const show = formData.get("show_verse") === "on";
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_show_verse", { p_show: show });
  if (error) return { ok: false, message: "Could not save. Please try again." };
  revalidatePath("/", "layout");
  return { ok: true, message: show ? "Daily verses are on." : "Daily verses are hidden." };
}
