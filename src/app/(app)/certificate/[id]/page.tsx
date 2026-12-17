import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { UuidSchema } from "@/lib/validation";
import { ROLE_LABEL } from "@/lib/roles";
import { formatDate } from "@/lib/dates";
import { certificateNumber, getCertificate } from "@/lib/certificate.server";
import { BrandWordmark } from "@/components/logo";
import { PrintButton } from "@/components/print-button";

export const metadata: Metadata = { title: "Certificate" };

// Landscape letter paper with small margins when printed (or saved as PDF).
const PRINT_CSS = "@page { size: letter landscape; margin: 0.4in; } @media print { html, body { background: #fff !important; } }";

export default async function CertificatePage({ params }: PageProps<"/certificate/[id]">) {
  const member = await requireMember();
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) notFound();
  const cert = await getCertificate(id);
  if (!cert) notFound();
  const admin = member.role === "admin";
  const revoked = !!cert.revoked_at;
  const number = certificateNumber(cert.number);

  return (
    <div className="space-y-6 print:space-y-0">
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <nav aria-label="Breadcrumb" className="text-sm text-muted">
          <Link href={admin ? `/admin/people` : "/progress"} className="font-bold text-forest underline-offset-4 hover:underline">
            {admin ? "People" : "Progress"}
          </Link>{" "}
          › Certificate {number}
        </nav>
        {!revoked && <PrintButton />}
      </div>

      {revoked && (
        <div role="alert" className="rounded-xl bg-terracotta-soft px-4 py-3 text-terracotta-ink print:hidden">
          <p className="font-bold">This certificate was revoked on {formatDate(cert.revoked_at)} and is no longer valid.</p>
          {admin && cert.revoke_reason && <p className="mt-1">Reason: {cert.revoke_reason}</p>}
        </div>
      )}

      <article
        aria-label={`Certificate ${number} for ${cert.learner}`}
        data-testid="certificate"
        className="relative mx-auto aspect-[11/8.5] w-full max-w-5xl overflow-hidden rounded-3xl border-[10px] border-forest bg-white p-[5%] text-center shadow-sm print:aspect-auto print:h-[7.5in] print:max-w-none print:rounded-none print:shadow-none"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-3 rounded-2xl border-2 border-pink/60 print:rounded-none" />
        <div className="relative flex h-full flex-col items-center justify-between gap-[2%]">
          <BrandWordmark tone="dark" className="h-auto w-[34%] max-w-80" priority />
          <div className="space-y-[1.2vw] print:space-y-3">
            <p className="text-[clamp(0.7rem,1.6vw,1.1rem)] font-bold tracking-[0.3em] text-pink uppercase">Certificate of completion</p>
            <p className="text-[clamp(0.8rem,1.6vw,1.15rem)] text-muted">This certifies that</p>
            <p className="text-[clamp(1.6rem,5vw,3.6rem)] leading-tight font-black text-forest" data-testid="certificate-name">{cert.learner}</p>
            <p className="mx-auto max-w-[80%] text-[clamp(0.8rem,1.7vw,1.2rem)]">
              completed <strong className="text-forest">{cert.path}</strong> as a {ROLE_LABEL[cert.role].toLowerCase()} at {cert.organization}
              {cert.signed_off_by ? <>, with practical sign-off by <strong className="text-forest">{cert.signed_off_by}</strong></> : null}.
            </p>
            {cert.courses.length > 0 && (
              <p className="mx-auto max-w-[85%] text-[clamp(0.6rem,1.2vw,0.9rem)] text-muted">{cert.courses.join(" · ")}</p>
            )}
          </div>
          <div className="grid w-full grid-cols-2 items-end gap-6 text-[clamp(0.65rem,1.3vw,0.95rem)]">
            <div className="border-t-2 border-forest pt-2 text-left">
              <p className="font-bold text-forest">{formatDate(cert.granted_at)}</p>
              <p className="text-muted">Date cleared (Calgary)</p>
            </div>
            <div className="border-t-2 border-forest pt-2 text-right">
              <p className="font-bold text-forest">{number}</p>
              <p className="text-muted">Certificate number</p>
            </div>
          </div>
        </div>
        {revoked && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/60">
            <p className="-rotate-12 rounded-2xl border-8 border-terracotta-ink px-8 py-2 text-[clamp(2rem,8vw,6rem)] font-black tracking-widest text-terracotta-ink uppercase">Revoked</p>
          </div>
        )}
      </article>

      <p className="text-center text-sm text-muted print:hidden">
        Private to {admin ? "the learner and admins" : "you and your admins"}. Use Print, then “Save as PDF”, to keep a copy.
      </p>
    </div>
  );
}
