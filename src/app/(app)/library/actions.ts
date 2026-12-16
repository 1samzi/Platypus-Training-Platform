"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireLearner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const Id = z.string().uuid();

/** Save or unsave a library item. Bookmarks are private to the learner (RLS). */
export async function toggleSaved(resourceId: string, save: boolean) {
  const member = await requireLearner();
  if (!Id.safeParse(resourceId).success) return;
  const supabase = await createClient();
  if (save) {
    await supabase
      .from("bookmarks")
      .upsert({ org_id: member.org_id, membership_id: member.id, resource_id: resourceId }, { ignoreDuplicates: true });
  } else {
    await supabase.from("bookmarks").delete().eq("resource_id", resourceId).eq("membership_id", member.id);
  }
  revalidatePath("/library");
  revalidatePath(`/library/${resourceId}`);
}
