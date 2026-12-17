import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

// /api/cron checks its own secret (Vercel Cron sends no session).
const PUBLIC_PREFIXES = ["/login", "/invite", "/auth", "/reset-password", "/api/cron"];

function isPublic(pathname: string) {
  return pathname === "/" || PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

export async function proxy(request: NextRequest) {
  const { response, hasSession } = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  // Optimistic gate only. Real authorization happens in lib/auth.ts and in RLS.
  if (!hasSession && !isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"],
};
