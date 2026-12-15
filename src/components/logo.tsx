/** Placeholder platypus emblem. Replaceable by admins in a later milestone (brief: "Allow admins to replace photos and logo"). */
export function PlatypusMark({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <ellipse cx="30" cy="30" rx="22" ry="19" fill="var(--color-mascot)" />
      <path d="M40 34c6-3 15-3 19 1 3 3 0 8-6 8-6 0-11-2-15-5z" fill="#4f6b63" />
      <circle cx="33" cy="24" r="3.2" fill="#0b1f1a" />
      <circle cx="34" cy="23" r="1" fill="#fff" />
      <path d="M14 22c2-5 6-8 11-9" stroke="#fff" strokeOpacity=".55" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ tone = "light" }: { tone?: "light" | "dark" }) {
  const color = tone === "light" ? "text-white" : "text-forest";
  return (
    <span className="flex items-center gap-3">
      <PlatypusMark className="h-11 w-11 shrink-0" />
      <span className={`font-display text-xl leading-5 font-black ${color}`}>
        Platypus
        <br />
        Academy
      </span>
    </span>
  );
}
