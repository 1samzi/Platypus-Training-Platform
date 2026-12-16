"use client";
import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  pendingText = "Working…",
  className = "btn-primary",
  pending: forced,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  /** For forms submitted through onSubmit (useFormStatus does not see those). */
  pending?: boolean;
}) {
  const status = useFormStatus();
  const pending = forced ?? status.pending;
  return (
    <button type="submit" className={className} disabled={pending} aria-disabled={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
