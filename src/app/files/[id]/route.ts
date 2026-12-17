import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { UuidSchema } from "@/lib/validation";
import { signedReadUrl, visibleFile } from "@/lib/files.server";

const PRIVATE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

function notFound() {
  return new NextResponse("Not found", { status: 404, headers: PRIVATE });
}

// Every file request is checked against row-level security, then answered with a two-minute
// signed link. The storage bucket itself is private, so links cannot be guessed or reused later.
export async function GET(request: NextRequest, { params }: RouteContext<"/files/[id]">) {
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) return notFound();
  const session = await getSession();
  if (!session?.member || session.expired) return notFound();
  const row = await visibleFile(id);
  if (!row || row.status !== "ready") return notFound();
  const url = await signedReadUrl(row, request.nextUrl.searchParams.get("download") === "1");
  if (!url) return notFound();
  return NextResponse.redirect(url, { status: 302, headers: PRIVATE });
}
