import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL, isRole } from "@/lib/roles";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Admin dashboard" };

function Stat({ label, value, tone }: { label: string; value: number | string; tone: string }) {
  return (
    <div className="card flex items-center gap-4">
      <span className={`h-12 w-2 rounded-full ${tone}`} aria-hidden="true" />
      <div>
        <p className="font-bold text-muted">{label}</p>
        <p className="font-display text-4xl font-black text-forest">{value}</p>
      </div>
    </div>
  );
}

export default async function AdminHome() {
  await requireRole("admin");
  const supabase = await createClient();
  const [{ data: org }, members, invites] = await Promise.all([
    supabase.from("organizations").select("name").maybeSingle(),
    supabase.from("memberships").select("id, display_name, role, active, joined_at").order("joined_at", { ascending: false }),
    supabase.from("invites").select("id, expires_at").is("accepted_at", null).is("revoked_at", null),
  ]);

  const all = members.data ?? [];
  const active = all.filter((m) => m.active);
  const openInvites = (invites.data ?? []).filter((i) => new Date(i.expires_at) > new Date()).length;
  const failed = members.error || invites.error;

  return (
    <>
      <PageHeader eyebrow={org?.name ?? "Admin"} title="Admin dashboard">
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/admin/people" className="btn-primary">Invite member</Link>
        </div>
      </PageHeader>

      {failed ? (
        <p role="alert" className="rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">
          We could not load the dashboard. Refresh the page to retry.
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Active members" value={active.length} tone="bg-mint" />
            <Stat label="Pending invitations" value={openInvites} tone="bg-slate-ink" />
            <Stat label="Deactivated" value={all.length - active.length} tone="bg-terracotta" />
          </div>
          <p className="mt-4 rounded-xl bg-slate-soft px-4 py-3 text-sm font-semibold text-slate-ink">
            Overdue, pending-review and field-ready counts appear here once training is assigned.
          </p>

          <section className="card mt-6" aria-labelledby="recent">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="recent" className="text-2xl font-black text-forest">Team</h2>
              <Link href="/admin/people" className="font-bold text-forest underline underline-offset-4">Manage people →</Link>
            </div>
            {active.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="text-sm text-muted">
                    <tr>
                      <th scope="col" className="py-2 pr-4">Name</th>
                      <th scope="col" className="py-2 pr-4">Role</th>
                      <th scope="col" className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {active.slice(0, 8).map((m) => (
                      <tr key={m.id}>
                        <td className="py-3 pr-4 font-bold">{m.display_name}</td>
                        <td className="py-3 pr-4">{isRole(m.role) ? ROLE_LABEL[m.role] : m.role}</td>
                        <td className="py-3">
                          {m.role === "admin" ? (
                            <span className="text-muted">—</span>
                          ) : (
                            <span className="badge bg-slate-soft text-slate-ink">No training assigned</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted">No members yet.</p>
            )}
          </section>
        </>
      )}
    </>
  );
}
