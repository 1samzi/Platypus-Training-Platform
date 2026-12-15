"use client";
import { useActionState } from "react";
import { requestPasswordReset } from "../actions";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";

export function ForgotForm() {
  const [state, action] = useActionState(requestPasswordReset, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <div>
        <label htmlFor="email" className="field-label">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required className="field-input" />
      </div>
      <FormStatus state={state} />
      <SubmitButton pendingText="Sending…" className="btn-primary w-full">Send reset link</SubmitButton>
    </form>
  );
}
