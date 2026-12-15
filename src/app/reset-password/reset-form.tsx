"use client";
import { useActionState } from "react";
import { updatePassword } from "./actions";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";

export function ResetForm() {
  const [state, action] = useActionState(updatePassword, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <div>
        <label htmlFor="password" className="field-label">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} className="field-input" />
      </div>
      <div>
        <label htmlFor="confirm" className="field-label">Confirm password</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required className="field-input" />
      </div>
      <FormStatus state={state} />
      <SubmitButton pendingText="Saving…" className="btn-primary w-full">Save password</SubmitButton>
    </form>
  );
}
