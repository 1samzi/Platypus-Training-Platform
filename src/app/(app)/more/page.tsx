import type { Metadata } from "next";
import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { navFor } from "@/components/shell/nav-config";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "More" };

export default async function More() {
  const member = await requireMember();
  const { rail, bottom } = navFor(member.role);
  const extra = rail.filter((r) => r.href !== "/settings" && !bottom.some((b) => b.href === r.href));
  return (
    <>
      <PageHeader title="More" />
      <ul className="card divide-y divide-line p-0 sm:p-0">
        {extra.map((r) => (
          <li key={r.href}>
            <Link href={r.href} className="flex min-h-14 items-center justify-between px-5 font-bold text-forest">
              {r.label} <span aria-hidden="true">›</span>
            </Link>
          </li>
        ))}
        {member.role !== "admin" && (
          <li>
            <Link href="/notifications" className="flex min-h-14 items-center justify-between px-5 font-bold text-forest">
              Updates <span aria-hidden="true">›</span>
            </Link>
          </li>
        )}
        <li>
          <Link href="/settings" className="flex min-h-14 items-center justify-between px-5 font-bold text-forest">
            Settings <span aria-hidden="true">›</span>
          </Link>
        </li>
        <li>
          <form action="/auth/signout" method="post">
            <button type="submit" className="flex min-h-14 w-full items-center px-5 text-left font-bold text-terracotta-ink">
              Sign out
            </button>
          </form>
        </li>
      </ul>
    </>
  );
}
