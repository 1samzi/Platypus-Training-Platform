import Link from "next/link";
import type { Metadata } from "next";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Reset password" };

export default function Forgot() {
  return (
    <div className="card mx-auto w-full max-w-md space-y-5">
      <Link href="/login" className="text-sm font-bold text-forest underline underline-offset-4">← Back to sign in</Link>
      <h1 className="text-3xl font-black text-forest">Reset your password</h1>
      <p className="text-muted">Enter the email you were invited with. We will send a link to choose a new password.</p>
      <ForgotForm />
    </div>
  );
}
