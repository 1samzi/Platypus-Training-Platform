"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "./nav-config";
import { Icon } from "./icons";

function isActive(pathname: string, href: string) {
  // Section homes (/admin, /sales, /tech) only match exactly; others match their subtree.
  if (href === "/admin" || href === "/sales" || href === "/tech") return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}

export function RailLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <li key={item.href} className={item.divider ? "mt-3 border-t border-line pt-3" : undefined}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] transition-colors ${
                active ? "bg-mint-soft font-bold text-forest" : "font-medium text-muted hover:bg-ivory hover:text-ink"
              }`}
            >
              <Icon name={item.icon} className="h-5 w-5" />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function BottomLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-bold ${
                active ? "text-forest" : "text-muted"
              }`}
            >
              <span className={`rounded-full px-3 py-1 ${active ? "bg-mint-soft" : ""}`}>
                <Icon name={item.icon} className="h-6 w-6" />
              </span>
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
