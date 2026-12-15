export const ROLES = ["admin", "sales", "tech"] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export const ROLE_HOME: Record<Role, string> = {
  admin: "/admin",
  sales: "/sales",
  tech: "/tech",
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  sales: "Sales rep",
  tech: "Technician",
};

/** Only allow same-site relative paths as post-login destinations. */
export function safeNextPath(next: unknown): string | null {
  if (typeof next !== "string") return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  return next;
}

/** Where a member should land after sign-in, honouring `next` only inside their own area. */
export function landingFor(role: Role, next?: unknown): string {
  const home = ROLE_HOME[role];
  const path = safeNextPath(next);
  if (!path) return home;
  const shared = ["/settings", "/training", "/library", "/progress", "/more"];
  if (path === home || path.startsWith(home + "/")) return path;
  if (role !== "admin" && shared.some((p) => path === p || path.startsWith(p + "/"))) return path;
  return home;
}
