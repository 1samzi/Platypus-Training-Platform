import type { Metadata } from "next";
import Link from "next/link";
import { PlatypusMark } from "@/components/logo";
import { findOpenInvite } from "@/lib/invites.server";
import { ROLE_LABEL } from "@/lib/roles";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = { title: "Accept invitation", referrer: "no-referrer" };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const invite = await findOpenInvite(token);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="flex items-center gap-3">
        <PlatypusMark className="h-12 w-auto" />
        <span className="font-display text-2xl font-black text-forest">Platypus Academy</span>
      </div>
      {invite ? (
        <div className="card space-y-5">
          <div>
            <h1 className="text-3xl font-black text-forest">Welcome, {invite.displayName.split(" ")[0]}.</h1>
            <p className="mt-2 text-muted">
              You have been invited as <strong className="text-ink">{ROLE_LABEL[invite.role]}</strong> using{" "}
              <strong className="text-ink">{invite.email}</strong>. Choose a password to finish setting up your account.
            </p>
          </div>
          <AcceptForm token={token} email={invite.email} />
          {invite.role === "admin" && (
            <p className="text-sm text-muted">Admins also set up an authenticator app on the next screen.</p>
          )}
        </div>
      ) : (
        <div className="card space-y-4">
          <h1 className="text-2xl font-black text-forest">This invitation can’t be used</h1>
          <p className="text-muted">
            It may have expired, been replaced by a newer invitation, been revoked or already used. Ask your
            Platypus admin to send a new one.
          </p>
          <Link href="/login" className="btn-secondary">Go to sign in</Link>
        </div>
      )}
    </main>
  );
}
