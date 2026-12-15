import { ROLE_LABEL, isRole } from "@/lib/roles";
import { Notice } from "./form-status";

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="mb-8 space-y-2">
      {eyebrow && <p className="text-sm font-bold tracking-[0.2em] text-muted uppercase">{eyebrow}</p>}
      <h1 className="text-4xl leading-tight font-black text-forest sm:text-5xl">{title}</h1>
      {children}
    </header>
  );
}

export function EmptyState({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-line bg-white/60 p-6 text-center sm:p-8">
      <p className="font-display text-xl font-black text-forest">{title}</p>
      <div className="mx-auto mt-2 max-w-prose text-muted">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.floor(value)));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-3 w-full overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full bg-mint" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Banners shown after sign-in redirects. */
export function ArrivalNotices({ entrance, welcome, role }: { entrance?: unknown; welcome?: unknown; role: string }) {
  return (
    <div className="mb-6 space-y-3 empty:hidden">
      {welcome === "1" && <Notice tone="success">Your account is ready. Welcome to Platypus Academy.</Notice>}
      {isRole(entrance) && entrance !== role && isRole(role) && (
        <Notice tone="info">
          You used the {ROLE_LABEL[entrance]} sign-in, but your account is set up as {ROLE_LABEL[role]}, so we brought
          you to your home.
        </Notice>
      )}
    </div>
  );
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}
