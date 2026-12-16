import type { Metadata } from "next";
import { requireLearner } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui";
import { NotificationList } from "@/components/notification-list";
import { SubmitButton } from "@/components/submit-button";
import { getNotifications, syncNotifications } from "@/lib/notifications.server";
import { markAllRead } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

export default async function Notifications() {
  await requireLearner();
  const unread = await syncNotifications();
  const items = await getNotifications();
  return (
    <>
      <PageHeader eyebrow="Notifications" title="Updates">
        <p className="text-lg text-muted">Assignments, due dates and sign-off decisions.</p>
      </PageHeader>
      {items.length === 0 ? (
        <EmptyState title="Nothing new">When training is assigned, due soon or reviewed, it will show up here.</EmptyState>
      ) : (
        <section className="card" aria-label="Notifications">
          {unread > 0 && (
            <form action={markAllRead} className="mb-2 flex justify-end">
              <SubmitButton className="btn-secondary btn-sm" pendingText="Marking…">Mark all as read</SubmitButton>
            </form>
          )}
          <NotificationList items={items} />
        </section>
      )}
    </>
  );
}
