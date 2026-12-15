import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function signOut(request: NextRequest, notice: string) {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL(`/login?notice=${notice}`, request.url), { status: 303 });
}

// GET is used by server-side guards when an account has been deactivated.
export async function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get("reason");
  return signOut(request, reason === "inactive" ? "inactive" : "signed-out");
}

// Sign-out buttons POST here (Next.js checks the Origin header for same-site requests).
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  return signOut(request, "signed-out");
}
