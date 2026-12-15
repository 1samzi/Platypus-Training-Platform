import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 text-center">
      <p className="text-sm font-bold tracking-[0.2em] text-muted uppercase">404</p>
      <h1 className="text-3xl font-black text-forest">Page not found</h1>
      <Link href="/" className="btn-primary mx-auto">Go to my home</Link>
    </main>
  );
}
