import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 text-center">
      <p className="text-sm font-bold text-muted">403</p>
      <h1 className="text-2xl font-black text-ink">You don’t have access to this page</h1>
      <p className="text-muted">This area is for Platypus admins. Your home has everything assigned to you.</p>
      <Link href="/" className="btn-primary mx-auto">Go to my home</Link>
    </main>
  );
}
