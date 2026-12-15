export type FormState = { ok: boolean; message: string } | null;

export function FormStatus({ state }: { state: FormState }) {
  if (!state?.message) return null;
  return (
    <p
      role={state.ok ? "status" : "alert"}
      className={`rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
        state.ok ? "bg-mint-soft text-mint-ink" : "bg-terracotta-soft text-terracotta-ink"
      }`}
    >
      {state.message}
    </p>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "success" | "warning"; children: React.ReactNode }) {
  const styles = {
    info: "bg-slate-soft text-slate-ink",
    success: "bg-mint-soft text-mint-ink",
    warning: "bg-terracotta-soft text-terracotta-ink",
  }[tone];
  return (
    <p role="status" className={`rounded-xl px-4 py-3 text-sm font-semibold ${styles}`}>
      {children}
    </p>
  );
}
