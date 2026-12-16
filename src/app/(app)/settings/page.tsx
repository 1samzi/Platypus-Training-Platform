import type { Metadata } from "next";
import { requireMember } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/roles";
import { PageHeader } from "@/components/ui";
import { getShowVerse } from "@/lib/library.server";
import { VerseForm } from "./verse-form";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  const member = await requireMember();
  const showVerse = member.role === "admin" ? null : await getShowVerse();
  return (
    <>
      <PageHeader eyebrow="Settings" title="Your account" />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-4" aria-labelledby="profile">
          <h2 id="profile" className="text-xl font-black text-forest">Profile</h2>
          <dl className="space-y-3">
            <div><dt className="text-sm font-bold text-muted">Name</dt><dd className="text-lg">{member.display_name}</dd></div>
            <div><dt className="text-sm font-bold text-muted">Email</dt><dd className="text-lg break-all">{member.email}</dd></div>
            <div><dt className="text-sm font-bold text-muted">Role</dt><dd className="text-lg">{ROLE_LABEL[member.role]}</dd></div>
          </dl>
          <p className="text-sm text-muted">Your role is set by your admin. Contact them if anything here is wrong.</p>
        </section>
        {showVerse !== null && (
          <section id="verses" className="card space-y-4 scroll-mt-24" aria-labelledby="verses-heading">
            <h2 id="verses-heading" className="text-xl font-black text-forest">Daily card</h2>
            <VerseForm showVerse={showVerse} />
          </section>
        )}
        <section className="card space-y-4" aria-labelledby="security">
          <h2 id="security" className="text-xl font-black text-forest">Security</h2>
          {member.role === "admin" && <p>Two-step verification is <strong>on</strong> for this account.</p>}
          <p className="text-muted">To change your password, sign out and use “Forgot password?”.</p>
          <form action="/auth/signout" method="post">
            <button type="submit" className="btn-secondary">Sign out</button>
          </form>
        </section>
      </div>
    </>
  );
}
