import Image, { type StaticImageData } from "next/image";
import horizontal from "../../public/brand/horizontal.png";
import horizontalOnDark from "../../public/brand/horizontal-on-dark.png";
import script from "../../public/brand/script.png";
import scriptOnDark from "../../public/brand/script-on-dark.png";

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

/** Top bar: the one-line wordmark (no mascot, owner request). */
export function Wordmark({ tone = "dark" }: { tone?: "light" | "dark" }) {
  return <BrandWordmark variant="horizontal" tone={tone} className="h-4 w-auto sm:h-5" priority />;
}
