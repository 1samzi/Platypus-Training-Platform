import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { isRole, ROLE_HOME, safeNextPath } from "@/lib/roles";
import { ENTRANCES } from "../entrances";
import { SignInForm } from "./sign-in-form";
import { Icon } from "@/components/shell/icons";
import { BrandWordmark } from "@/components/logo";

export async function generateMetadata({ params }: PageProps<"/login/[role]">) {
  const { role } = await params;
  const e = ENTRANCES.find((x) => x.role === role);
  return { title: e ? `${e.title} sign in` : "Sign in" };
}

export default async function RoleLogin({ params, searchParams }: PageProps<"/login/[role]">) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  const entrance = ENTRANCES.find((e) => e.role === role)!;

  // Already signed in? Go to the home your stored role allows.
  const session = await getSession();
  if (session?.member && !session.expired) redirect(session.member.role === "admin" ? "/mfa" : ROLE_HOME[session.member.role]);

  const { next } = await searchParams;
  return (
    <div className="mx-auto grid w-full max-w-4xl overflow-hidden rounded-3xl border border-line bg-white shadow-sm md:grid-cols-2">
      <div className={`hidden items-center justify-center p-8 md:flex ${entrance.panel}`} aria-hidden="true">
        <span className={`flex h-20 w-20 items-center justify-center rounded-2xl text-white ${entrance.tile}`}><Icon name={entrance.icon} className="h-10 w-10" /></span>
      </div>
      <div className="space-y-7 p-6 sm:p-10">
        <Link href="/login" className="text-sm font-bold text-forest underline underline-offset-4">← All sign-ins</Link>
        <div>
          <BrandWordmark variant="horizontal" className="mt-6 mb-3 block h-4 w-auto" />
          <h1 className="mt-1 text-2xl font-black text-ink">{entrance.title}</h1>
          <p className="mt-1 text-muted">{entrance.blurb}</p>
        </div>
        <SignInForm entrance={role} next={safeNextPath(next) ?? undefined} />
      </div>
    </div>
  );
}
