/**
 * Platypus Academy emblem, redrawn as vector art from the supplied artwork so it stays
 * sharp at any size. Pink is reserved for the mascot (DECISIONS.md D-001).
 */
export function PlatypusMark({ className = "h-10 w-auto", title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 160 104"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      {/* sparkle lines */}
      <g stroke="#ffffff" strokeWidth="5" strokeLinecap="round">
        <path d="M112 22 L117 8" />
        <path d="M124 30 L137 20" />
        <path d="M128 44 L143 42" />
      </g>
      {/* body */}
      <path
        d="M14 86 C6 86 4 74 10 62 C18 40 38 26 62 26 C84 26 98 38 104 54 L110 70 C112 78 106 86 96 86 Z"
        fill="#f4a6b8"
      />
      {/* soft highlight */}
      <path d="M30 46 C38 36 50 32 62 32" stroke="#fbd0da" strokeWidth="6" strokeLinecap="round" fill="none" />
      {/* tail hint */}
      <path d="M10 70 C4 72 2 80 8 84" stroke="#e98ea4" strokeWidth="4" strokeLinecap="round" fill="none" />
      {/* bill */}
      <path
        d="M90 61 C104 53 128 53 148 59 C158 62 158 72 149 75 C130 81 104 79 92 73 C85 70 85 64 90 61 Z"
        fill="#fbe3e2"
        stroke="#3b2a2f"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path d="M98 70 C114 73 132 72 148 68" stroke="#3b2a2f" strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="134" cy="61" r="2.2" fill="#3b2a2f" />
      <circle cx="142" cy="62" r="2.2" fill="#3b2a2f" />
      {/* eye */}
      <circle cx="80" cy="49" r="4.6" fill="#3b2a2f" />
      <circle cx="81.6" cy="47.4" r="1.5" fill="#ffffff" />
      {/* cheek */}
      <ellipse cx="80" cy="64" rx="6" ry="3.5" fill="#ec8fa6" opacity=".55" />
    </svg>
  );
}

export function Wordmark({ tone = "light", subtitle = false }: { tone?: "light" | "dark"; subtitle?: boolean }) {
  const color = tone === "light" ? "text-white" : "text-forest";
  return (
    <span className="flex items-center gap-3">
      <PlatypusMark className="h-10 w-auto shrink-0" />
      <span className="flex flex-col">
        <span className={`font-display text-xl leading-[1.05] font-black tracking-wide uppercase ${color}`}>
          Platypus
          <br />
          Academy
        </span>
        {subtitle && (
          <span className={`mt-1 text-xs leading-4 ${tone === "light" ? "text-white/85" : "text-muted"}`}>
            Internal training by Platypus Window Wash
          </span>
        )}
      </span>
    </span>
  );
}

/** Stacked lockup used on the login screen and the desktop rail. */
export function Lockup({ tone = "light" }: { tone?: "light" | "dark" }) {
  const color = tone === "light" ? "text-white" : "text-forest";
  return (
    <span className="flex flex-col items-start gap-2">
      <PlatypusMark className="h-20 w-auto" />
      <span className={`font-display text-[1.9rem] leading-[1.02] font-black tracking-wide uppercase ${color}`}>
        Platypus
        <br />
        Academy
      </span>
      <span className={`text-sm leading-5 ${tone === "light" ? "text-white/90" : "text-muted"}`}>
        Internal training by
        <br />
        Platypus Window Wash
      </span>
    </span>
  );
}
