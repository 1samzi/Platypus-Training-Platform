"use client";
import { useActionState } from "react";
import Link from "next/link";
import { signIn } from "../actions";
import { RememberCheckbox } from "@/components/remember-checkbox";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";

export function SignInForm({ entrance, next }: { entrance: string; next?: string }) {
  const [state, action] = useActionState(signIn, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="entrance" value={entrance} />
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label htmlFor="email" className="field-label">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="field-input" />
      </div>
      <div>
        <label htmlFor="password" className="field-label">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field-input" />
      </div>
      <RememberCheckbox />
      <FormStatus state={state} />
      <SubmitButton pendingText="Signing in…" className="btn-primary w-full">Sign in</SubmitButton>
      <p className="text-center text-sm">
        <Link href="/login/forgot" className="font-bold text-forest underline underline-offset-4">Forgot password?</Link>
      </p>
    </form>
  );
}
