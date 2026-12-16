import Image, { type StaticImageData } from "next/image";
import horizontal from "../../public/brand/horizontal.png";
import horizontalOnDark from "../../public/brand/horizontal-on-dark.png";
import script from "../../public/brand/script.png";
import scriptOnDark from "../../public/brand/script-on-dark.png";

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

/**
 * Supplied wordmarks (design/logos, cleaned by `pnpm brand:build`). Script is the primary
 * lockup; Horizontal is for tight bars. Sport, Stacked and Varsity are built too
 * (public/brand) if the owner prefers one of those: swap the imports above.
 */
const WORDMARKS: Record<"script" | "horizontal", Record<"light" | "dark", StaticImageData>> = {
  script: { light: scriptOnDark, dark: script },
  horizontal: { light: horizontalOnDark, dark: horizontal },
};

/**
 * `tone="light"` is for the forest navigation (ivory + pink); `tone="dark"` is for ivory
 * pages (forest + pink). Size it with a height class; width follows the artwork.
 */
export function BrandWordmark({
  variant = "script",
  tone = "dark",
  className = "h-10 w-auto",
  priority = false,
}: {
  variant?: "script" | "horizontal";
  tone?: "light" | "dark";
  className?: string;
  priority?: boolean;
}) {
  return <Image src={WORDMARKS[variant][tone]} alt="Platypus Academy" className={className} priority={priority} />;
}

/** Desktop rail: script wordmark with the company line. */
export function Lockup() {
  return (
    <span className="flex flex-col items-start gap-3">
      <BrandWordmark tone="light" className="h-auto w-60" priority />
      <span className="text-sm leading-5 text-white/90">Internal training by Platypus Window Wash</span>
    </span>
  );
}

/** Mobile top bar: mascot plus the one-line wordmark. */
export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <PlatypusMark className="h-8 w-auto shrink-0" />
      <BrandWordmark variant="horizontal" tone="light" className="h-4 w-auto sm:h-5" priority />
    </span>
  );
}
