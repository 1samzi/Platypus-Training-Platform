"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireLearner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Marks one reminder read and opens what it points to. */
export async function openNotification(id: string) {
  await requireLearner();
  if (!z.string().uuid().safeParse(id).success) redirect("/notifications");
  const supabase = await createClient();
  // RLS limits both the update and the read to the owner.
  await supabase.rpc("mark_notifications_read", { p_ids: [id] });
  const { data } = await supabase.from("notifications").select("link").eq("id", id).maybeSingle();
  revalidatePath("/", "layout");
  const link = typeof data?.link === "string" && data.link.startsWith("/") && !data.link.startsWith("//") ? data.link : "/notifications";
  redirect(link);
}

export async function markAllRead() {
  await requireLearner();
  const supabase = await createClient();
  await supabase.rpc("mark_notifications_read", { p_ids: null });
  revalidatePath("/", "layout");
}
