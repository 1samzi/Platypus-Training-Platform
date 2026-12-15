"use client";
import { useActionState } from "react";
import { acceptInvite } from "./actions";
import { RememberCheckbox } from "@/components/remember-checkbox";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";

export function AcceptForm({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState(acceptInvite.bind(null, token), null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <div>
        <label htmlFor="password" className="field-label">Password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} aria-describedby="pw-help" className="field-input" />
        <p id="pw-help" className="mt-1 text-sm text-muted">At least 10 characters, with letters and numbers.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="field-label">Confirm password</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required className="field-input" />
      </div>
      <RememberCheckbox />
      <FormStatus state={state} />
      <SubmitButton pendingText="Creating account…" className="btn-primary w-full">Create account</SubmitButton>
    </form>
  );
}
