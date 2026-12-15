"use client";
import { useActionState, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { ROLE_LABEL, ROLES } from "@/lib/roles";
import {
  createCohort,
  createInvite,
  resendInvite,
  revokeInvite,
  setMemberActive,
  setMemberCohort,
  setMemberRole,
  type PeopleState,
} from "./actions";

export type CohortOption = { id: string; label: string };

function formatExpiry(iso?: string) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Edmonton" }).format(new Date(iso));
}

function InviteLink({ state }: { state: PeopleState }) {
  const [copied, setCopied] = useState(false);
  if (!state?.ok || !state.link) return null;
  return (
    <div className="space-y-2 rounded-xl bg-mint-soft p-3" data-testid="invite-link-box">
      <label htmlFor="invite-link" className="text-sm font-bold text-mint-ink">Invitation link (expires {formatExpiry(state.expiresAt)} Calgary time)</label>
      <div className="flex gap-2">
        <input id="invite-link" readOnly value={state.link} className="field-input min-h-10 font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn-secondary btn-sm shrink-0"
          onClick={async () => {
            await navigator.clipboard.writeText(state.link!);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

export function InviteForm({ cohorts }: { cohorts: CohortOption[] }) {
  const [state, action] = useActionState(createInvite, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="displayName" className="field-label">Name</label>
          <input id="displayName" name="displayName" required maxLength={80} autoComplete="off" className="field-input" />
        </div>
        <div>
          <label htmlFor="inviteEmail" className="field-label">Email</label>
          <input id="inviteEmail" name="email" type="email" required autoComplete="off" className="field-input" />
        </div>
        <div>
          <label htmlFor="role" className="field-label">Role</label>
          <select id="role" name="role" required defaultValue="sales" className="field-input">
            {ROLES.map((r) => (
              <option key={r} value={r}>{ROLE_LABEL[r]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="cohortId" className="field-label">Cohort <span className="font-normal text-muted">(optional)</span></label>
          <select id="cohortId" name="cohortId" defaultValue="" className="field-input">
            <option value="">No cohort</option>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </div>
      </div>
      <FormStatus state={state} />
      <InviteLink state={state} />
      <SubmitButton pendingText="Creating…">Create invitation</SubmitButton>
    </form>
  );
}

export function CohortForm() {
  const [state, action] = useActionState(createCohort, null);
  return (
    <form action={action} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div>
          <label htmlFor="label" className="field-label">Cohort name</label>
          <input id="label" name="label" required maxLength={80} placeholder="Spring 2027 crew" className="field-input" />
        </div>
        <div>
          <label htmlFor="startDate" className="field-label">Start date</label>
          <input id="startDate" name="startDate" type="date" className="field-input" />
        </div>
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-secondary" pendingText="Adding…">Add cohort</SubmitButton>
    </form>
  );
}

export function MemberControls({
  membershipId,
  name,
  role,
  cohortId,
  active,
  cohorts,
}: {
  membershipId: string;
  name: string;
  role: string;
  cohortId: string | null;
  active: boolean;
  cohorts: CohortOption[];
}) {
  const [roleState, roleAction] = useActionState(setMemberRole.bind(null, membershipId), null);
  const [cohortState, cohortAction] = useActionState(setMemberCohort.bind(null, membershipId), null);
  const [activeState, activeAction] = useActionState(setMemberActive.bind(null, membershipId, !active), null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <form action={roleAction} className="flex items-end gap-2">
          <label className="sr-only" htmlFor={`role-${membershipId}`}>Role for {name}</label>
          <select id={`role-${membershipId}`} name="role" defaultValue={role} className="field-input min-h-9 w-36 py-1 text-sm">
            {ROLES.map((r) => (
              <option key={r} value={r}>{ROLE_LABEL[r]}</option>
            ))}
          </select>
          <SubmitButton className="btn-secondary btn-sm" pendingText="…">Save role</SubmitButton>
        </form>
        <form action={cohortAction} className="flex items-end gap-2">
          <label className="sr-only" htmlFor={`cohort-${membershipId}`}>Cohort for {name}</label>
          <select id={`cohort-${membershipId}`} name="cohortId" defaultValue={cohortId ?? ""} className="field-input min-h-9 w-40 py-1 text-sm">
            <option value="">No cohort</option>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
          <SubmitButton className="btn-secondary btn-sm" pendingText="…">Save cohort</SubmitButton>
        </form>
        <form
          action={activeAction}
          onSubmit={(e) => {
            if (active && !window.confirm(`Deactivate ${name}? They will be signed out everywhere immediately.`)) e.preventDefault();
          }}
        >
          <SubmitButton className={active ? "btn-danger btn-sm" : "btn-primary btn-sm"} pendingText="…">
            {active ? "Deactivate" : "Reactivate"}
          </SubmitButton>
        </form>
      </div>
      <FormStatus state={roleState ?? cohortState ?? activeState} />
    </div>
  );
}

export function InviteControls({ inviteId, email }: { inviteId: string; email: string }) {
  const [resendState, resendAction] = useActionState(resendInvite.bind(null, inviteId), null);
  const [revokeState, revokeAction] = useActionState(revokeInvite.bind(null, inviteId), null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <form action={resendAction}>
          <SubmitButton className="btn-secondary btn-sm" pendingText="…">New link</SubmitButton>
        </form>
        <form
          action={revokeAction}
          onSubmit={(e) => {
            if (!window.confirm(`Revoke the invitation for ${email}?`)) e.preventDefault();
          }}
        >
          <SubmitButton className="btn-danger btn-sm" pendingText="…">Revoke</SubmitButton>
        </form>
      </div>
      <FormStatus state={resendState?.link ? null : resendState ?? revokeState} />
      <InviteLink state={resendState} />
    </div>
  );
}
