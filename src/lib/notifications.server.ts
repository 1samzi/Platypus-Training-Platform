import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Notification = {
  id: string;
  kind: "assigned" | "due_soon" | "overdue" | "review_approved" | "review_changes" | "cleared" | "badge";
  title: string;
  body: string;
  link: string;
  created_at: string;
  read_at: string | null;
};

/**
 * Brings the learner's reminders up to date (each one is created once) and returns
 * the unread count. Admins get 0: reminders are for learners.
 */
export async function syncNotifications(): Promise<number> {
  const supabase = await createClient();
  // Badge updates first, so they are included in the unread count.
  await supabase.rpc("sync_badges");
  const { data, error } = await supabase.rpc("sync_notifications");
  return error ? 0 : ((data as number | null) ?? 0);
}

export async function getNotifications(limit = 50): Promise<Notification[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, kind, title, body, link, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as Notification[];
}
