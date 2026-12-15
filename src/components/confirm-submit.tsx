"use client";
import { useFormStatus } from "react-dom";

/** Submit button that asks before an irreversible action. */
export function ConfirmSubmit({ children, message, className = "btn-danger btn-sm", label }: { children: React.ReactNode; message: string; className?: string; label?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      aria-label={label}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
