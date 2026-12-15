import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ROLE_HOME, safeNextPath } from "@/lib/roles";
import { PlatypusMark } from "@/components/logo";
import { MfaFlow } from "./mfa-flow";

export const metadata: Metadata = { title: "Two-step verification" };

export default async function MfaPage({ searchParams }: PageProps<"/mfa">) {
  const session = await getSession();
  const { next } = await searchParams;
  const nextPath = safeNextPath(next);
  if (!session) redirect("/login");
  if (session.expired) redirect("/auth/signout?reason=expired");
  // Password reset for an MFA-protected account (any role) passes through here.
  const resetting = nextPath === "/reset-password";
  if (!session.member && !resetting) redirect("/auth/signout?reason=inactive");
  if (session.member && session.member.role !== "admin" && !resetting) redirect(ROLE_HOME[session.member.role]);
  if (session.aal === "aal2") redirect(nextPath ?? "/admin");

  const destination =
    nextPath && (resetting || nextPath === "/admin" || nextPath.startsWith("/admin/") || nextPath === "/settings")
      ? nextPath
      : "/admin";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="flex items-center gap-3">
        <PlatypusMark className="h-12 w-auto" />
        <span className="font-display text-2xl font-black text-forest">Platypus Academy</span>
      </div>
      <div className="card space-y-5">
        <MfaFlow mode={session.hasMfaFactor ? "verify" : "enroll"} destination={destination} />
      </div>
      <form action="/auth/signout" method="post" className="text-center">
        <button type="submit" className="text-sm font-bold text-forest underline underline-offset-4">
          Sign out
        </button>
      </form>
    </main>
  );
}
