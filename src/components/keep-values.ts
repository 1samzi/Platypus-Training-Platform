"use client";
import { startTransition } from "react";

/**
 * React 19 resets an uncontrolled form after its action runs, which would wipe a long
 * form when the server rejects it. Submitting through onSubmit keeps what was typed.
 * Pair with useActionState's isPending for the button state.
 */
export function keepValuesOnSubmit(action: (formData: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
}
