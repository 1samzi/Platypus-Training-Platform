import Link from "next/link";
import type { Metadata } from "next";
import { BrandWordmark, PlatypusMark } from "@/components/logo";
import { Notice } from "@/components/form-status";
import { noticeFor } from "@/lib/notices";
import { ENTRANCES } from "./entrances";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginChooser({ searchParams }: PageProps<"/login">) {
  const { notice, next } = await searchParams;
  const n = noticeFor(notice);
  const nextQuery = typeof next === "string" ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <div className="space-y-8">
      <header className="flex flex-col items-center gap-3 text-center">
        <PlatypusMark className="h-20 w-auto" />
        <h1>
          <BrandWordmark className="h-auto w-72 sm:w-96" priority />
        </h1>
        <p className="text-lg text-muted">Internal training by Platypus Window Wash. Choose your sign-in.</p>
      </header>
      {n && <Notice tone={n.tone}>{n.text}</Notice>}
      <ul className="grid gap-4 sm:grid-cols-3">
        {ENTRANCES.map((e) => (
          <li key={e.role}>
            <Link
              href={`/login/${e.role}${nextQuery}`}
              className="card flex h-full flex-col gap-3 transition hover:border-forest hover:shadow-md"
            >
              <span className={`flex h-28 items-end rounded-xl p-3 ${e.panel}`} aria-hidden="true">
                <span className="text-4xl">{e.emoji}</span>
              </span>
              <span className="font-display text-2xl font-black text-forest">{e.title}</span>
              <span className="text-muted">{e.blurb}</span>
              <span className="mt-auto font-bold text-forest">Sign in →</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-center text-sm text-muted">
        Accounts are by invitation only. New here? Use the link in your invitation.
      </p>
    </div>
  );
}
