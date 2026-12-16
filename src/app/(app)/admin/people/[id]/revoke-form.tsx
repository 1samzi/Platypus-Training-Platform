"use client";
import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { revokeClearance } from "../actions";

export function RevokeClearanceForm({ clearanceId, membershipId }: { clearanceId: string; membershipId: string }) {
  const [state, action] = useActionState(revokeClearance.bind(null, clearanceId, membershipId), null);
  return (
    <details>
      <summary className="cursor-pointer text-sm font-bold text-terracotta-ink">Revoke clearance</summary>
      <form action={action} className="mt-2 space-y-2">
        <label htmlFor={`reason-${clearanceId}`} className="field-label">Reason (kept in history)</label>
        <textarea id={`reason-${clearanceId}`} name="reason" required maxLength={1000} rows={2} className="field-input" />
        <FormStatus state={state} />
        <SubmitButton className="btn-danger btn-sm" pendingText="Revoking…">Revoke</SubmitButton>
      </form>
    </details>
  );
}
