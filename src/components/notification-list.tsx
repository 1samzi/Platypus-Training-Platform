import type { Notification } from "@/lib/notifications.server";
import { openNotification } from "@/app/(app)/notifications/actions";
import { formatDate } from "@/lib/dates";

const TONE: Record<Notification["kind"], { label: string; cls: string }> = {
  assigned: { label: "Assigned", cls: "bg-slate-soft text-slate-ink" },
  due_soon: { label: "Due soon", cls: "bg-pink-soft text-forest" },
  overdue: { label: "Overdue", cls: "bg-terracotta-soft text-terracotta-ink" },
  review_approved: { label: "Approved", cls: "bg-mint-soft text-mint-ink" },
  review_changes: { label: "Revision", cls: "bg-terracotta-soft text-terracotta-ink" },
  cleared: { label: "Field ready", cls: "bg-mint-soft text-mint-ink" },
  badge: { label: "Badge", cls: "bg-gold-soft text-gold-ink" },
};

export function NotificationList({ items }: { items: Notification[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((n) => {
        const tone = TONE[n.kind];
        return (
          <li key={n.id} data-testid={`notification-${n.kind}`}>
            <form action={openNotification.bind(null, n.id)}>
              <button type="submit" className="flex min-h-14 w-full items-start gap-3 py-3 text-left">
                <span
                  className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-pink"}`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`badge ${tone.cls}`}>{tone.label}</span>
                    <span className="text-sm text-muted">{formatDate(n.created_at)}</span>
                    {!n.read_at && <span className="sr-only">Unread.</span>}
                  </span>
                  <span className={`mt-1 block ${n.read_at ? "font-semibold" : "font-black"} text-forest`}>{n.title}</span>
                  {n.body && <span className="block text-muted">{n.body}</span>}
                </span>
                <span aria-hidden="true" className="mt-2 text-muted">›</span>
              </button>
            </form>
          </li>
        );
      })}
    </ul>
  );
}
