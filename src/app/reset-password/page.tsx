import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPassword() {
  const session = await getSession();
  if (!session) redirect("/login?notice=link-expired");
  // Accounts with MFA must verify their second factor before changing the password.
  if (session.hasMfaFactor && session.aal !== "aal2") redirect("/mfa?next=/reset-password");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4">
      <div className="card space-y-5">
        <h1 className="text-3xl font-black text-forest">Choose a new password</h1>
        <p className="text-muted">At least 10 characters, with letters and numbers.</p>
        <ResetForm />
      </div>
    </main>
  );
}
