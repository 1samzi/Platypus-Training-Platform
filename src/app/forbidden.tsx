import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 text-center">
      <p className="text-sm font-bold tracking-[0.2em] text-muted uppercase">403</p>
      <h1 className="text-3xl font-black text-forest">You don’t have access to this page</h1>
      <p className="text-muted">This area is for Platypus admins. Your home has everything assigned to you.</p>
      <Link href="/" className="btn-primary mx-auto">Go to my home</Link>
    </main>
  );
}
