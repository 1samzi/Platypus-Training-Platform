import type { Metadata } from "next";
import { formatDate } from "@/lib/dates";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL, isRole } from "@/lib/roles";
import { EmptyState, PageHeader } from "@/components/ui";
import { CohortForm, InviteControls, InviteForm, MemberControls, type CohortOption } from "./people-forms";

export const metadata: Metadata = { title: "People" };

type MemberRow = {
  id: string;
  user_id: string;
  email: string;
  display_name: string;
  role: string;
  active: boolean;
  joined_at: string;
  cohort_members: { cohort_id: string; cohorts: { label: string } | null }[];
};

type InviteRow = {
  id: string;
  email: string;
  display_name: string;
  role: string;
  expires_at: string;
  created_at: string;
};

function isExpired(iso: string) {
  return new Date(iso).getTime() <= Date.now();
}

const date = { format: (d: Date) => formatDate(d.toISOString()) };

function StatusBadge({ active }: { active: boolean }) {
  return active ? (
    <span className="badge bg-mint-soft text-mint-ink">Active</span>
  ) : (
    <span className="badge bg-terracotta-soft text-terracotta-ink">Deactivated</span>
  );
}

export default async function PeoplePage() {
  const me = await requireRole("admin");
  const supabase = await createClient();

  const [members, invites, cohorts] = await Promise.all([
    supabase
      .from("memberships")
      .select("id, user_id, email, display_name, role, active, joined_at, cohort_members(cohort_id, cohorts(label))")
      .order("active", { ascending: false })
      .order("display_name")
      .returns<MemberRow[]>(),
    supabase
      .from("invites")
      .select("id, email, display_name, role, expires_at, created_at")
      .is("accepted_at", null)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .returns<InviteRow[]>(),
    supabase.from("cohorts").select("id, label").order("label").returns<CohortOption[]>(),
  ]);

  const loadError = members.error || invites.error || cohorts.error;
  const cohortList = cohorts.data ?? [];
  return (
    <>
      <PageHeader eyebrow="Admin" title="People">
        <p className="text-lg text-muted">Invite staff, set roles and cohorts, and deactivate accounts.</p>
      </PageHeader>

      {loadError && (
        <p role="alert" className="mb-6 rounded-xl bg-terracotta-soft p-4 font-semibold text-terracotta-ink">
          We could not load everyone just now. Refresh the page to retry.
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <section className="card space-y-4" aria-labelledby="invite-heading">
          <h2 id="invite-heading" className="text-2xl font-black text-forest">Invite a person</h2>
          <p className="text-muted">
            Each invitation is for one person, works once and expires after 7 days. Creating a new one for the same
            email cancels the old link.
          </p>
          <InviteForm cohorts={cohortList} />
        </section>
        <section className="card space-y-4" aria-labelledby="cohort-heading">
          <h2 id="cohort-heading" className="text-2xl font-black text-forest">Cohorts</h2>
          {cohortList.length ? (
            <ul className="flex flex-wrap gap-2">
              {cohortList.map((c) => (
                <li key={c.id} className="badge bg-slate-soft text-sm text-slate-ink">{c.label}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">No cohorts yet. Use them to group people who start together.</p>
          )}
          <CohortForm />
        </section>
      </div>

      <section className="card mt-6 space-y-4" aria-labelledby="pending-heading">
        <h2 id="pending-heading" className="text-2xl font-black text-forest">Pending invitations</h2>
        {invites.data?.length ? (
          <ul className="divide-y divide-line">
            {invites.data.map((inv) => {
              const expired = isExpired(inv.expires_at);
              return (
                <li key={inv.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="font-bold">{inv.display_name}</p>
                    <p className="text-sm break-all text-muted">{inv.email}</p>
                    <p className="mt-1 flex flex-wrap gap-2 text-sm">
                      <span className="badge bg-slate-soft text-slate-ink">{isRole(inv.role) ? ROLE_LABEL[inv.role] : inv.role}</span>
                      {expired ? (
                        <span className="badge bg-terracotta-soft text-terracotta-ink">Expired</span>
                      ) : (
                        <span className="badge bg-slate-soft text-slate-ink">Expires {date.format(new Date(inv.expires_at))}</span>
                      )}
                    </p>
                  </div>
                  <InviteControls inviteId={inv.id} email={inv.email} />
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="No pending invitations">New invitations appear here until they are accepted.</EmptyState>
        )}
      </section>

      <section className="card mt-6 space-y-4" aria-labelledby="team-heading">
        <h2 id="team-heading" className="text-2xl font-black text-forest">Team</h2>
        {members.data?.length ? (
          <ul className="divide-y divide-line">
            {members.data.map((m) => {
              const cohort = m.cohort_members[0];
              const isMe = m.id === me.id;
              return (
                <li key={m.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between" data-testid={`member-${m.email}`}>
                  <div className="min-w-0">
                    <p className="font-bold">
                      {m.role === "admin" ? m.display_name : (
                        <Link href={`/admin/people/${m.id}`} className="text-forest underline-offset-4 hover:underline">{m.display_name}</Link>
                      )}{" "}
                      {isMe && <span className="text-sm font-normal text-muted">(you)</span>}
                    </p>
                    <p className="text-sm break-all text-muted">{m.email}</p>
                    <p className="mt-1 flex flex-wrap gap-2 text-sm">
                      <span className="badge bg-slate-soft text-slate-ink">{isRole(m.role) ? ROLE_LABEL[m.role] : m.role}</span>
                      <StatusBadge active={m.active} />
                      {cohort?.cohorts && <span className="badge bg-pink-soft text-forest">{cohort.cohorts.label}</span>}
                      <span className="text-muted">Joined {date.format(new Date(m.joined_at))}</span>
                    </p>
                  </div>
                  {isMe ? (
                    <p className="text-sm text-muted">Another admin must change your own role or access.</p>
                  ) : (
                    <MemberControls
                      key={`${m.id}-${m.active}-${m.role}-${cohort?.cohort_id ?? ""}`}
                      membershipId={m.id}
                      name={m.display_name}
                      role={m.role}
                      cohortId={cohort?.cohort_id ?? null}
                      active={m.active}
                      cohorts={cohortList}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="No team members yet">Invite your first sales rep or technician above.</EmptyState>
        )}
      </section>
    </>
  );
}
