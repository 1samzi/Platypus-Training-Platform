"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/browser";

type Enrollment = { factorId: string; qr: string; secret: string };

export function MfaFlow({ mode, destination }: { mode: "enroll" | "verify"; destination: string }) {
  const [supabase] = useState(() => createClient());
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Start each attempt exactly once, even when React runs effects twice in development.
  const started = useRef<number | null>(null);

  useEffect(() => {
    if (started.current === attempt) return;
    started.current = attempt;
    async function start() {
      setLoading(true);
      setError(null);
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) {
        setError("We could not load your security settings. Check your connection and retry.");
        setLoading(false);
        return;
      }
      if (mode === "verify") {
        const verified = data.totp.find((f) => f.status === "verified");
        setFactorId(verified?.id ?? null);
        if (!verified) setError("No authenticator is set up for this account. Contact another admin.");
        setLoading(false);
        return;
      }
      // Clear abandoned, unverified enrollments before starting a new one.
      for (const f of data.all.filter((f) => f.status === "unverified")) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)} ${crypto.randomUUID().slice(0, 6)}`,
      });
      if (enrollError || !enrolled) {
        setError("We could not start setup. Retry in a moment.");
      } else {
        setFactorId(enrolled.id);
        setEnrollment({ factorId: enrolled.id, qr: enrolled.totp.qr_code, secret: enrolled.totp.secret });
      }
      setLoading(false);
    }
    start();
  }, [supabase, mode, attempt]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    if (verifyError) {
      setBusy(false);
      setError("That code did not match. Check the time on your phone and try the newest code.");
      return;
    }
    // Full navigation so the server sees the upgraded (aal2) session cookie.
    window.location.assign(destination);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black text-forest">
          {mode === "enroll" ? "Set up two-step verification" : "Enter your verification code"}
        </h1>
        <p className="mt-2 text-muted">
          {mode === "enroll"
            ? "Admin accounts need an authenticator app (such as Google Authenticator, Microsoft Authenticator or 1Password). Scan the code, then enter the 6-digit number it shows."
            : "Open your authenticator app and enter the 6-digit code for Platypus Academy."}
        </p>
      </div>

      {loading && <p role="status" className="text-muted">Loading…</p>}

      {enrollment && (
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enrollment.qr} alt="QR code for your authenticator app" className="mx-auto h-48 w-48 rounded-xl border border-line bg-white p-2" />
          <details className="text-sm">
            <summary className="cursor-pointer font-bold text-forest">Can’t scan? Enter the key instead</summary>
            <code className="mt-2 block rounded-lg bg-ivory p-2 font-mono break-all" data-testid="totp-secret">
              {enrollment.secret}
            </code>
          </details>
        </div>
      )}

      {!loading && factorId && (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="code" className="field-label">6-digit code</label>
            <input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="field-input text-center font-mono text-2xl tracking-[0.4em]"
            />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={busy || code.length !== 6}>
            {busy ? "Checking…" : "Verify"}
          </button>
        </form>
      )}

      {error && (
        <div role="alert" className="space-y-3 rounded-xl bg-terracotta-soft p-3 text-sm font-semibold text-terracotta-ink">
          <p>{error}</p>
          {!factorId && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setAttempt((n) => n + 1)}>
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  );
}
