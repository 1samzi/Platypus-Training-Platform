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
    <ul className="space-y-1.5">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-12 items-center gap-3 rounded-xl px-4 font-bold transition-colors ${
                active ? "bg-marigold text-forest" : "text-white/90 hover:bg-forest-700 hover:text-white"
              }`}
            >
              <Icon name={item.icon} />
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
                active ? "text-marigold" : "text-white/85"
              }`}
            >
              <span className={`rounded-full px-3 py-1 ${active ? "bg-forest-600" : ""}`}>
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
