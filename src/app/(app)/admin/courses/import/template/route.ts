import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { buildCourseTemplate } from "@/lib/course-template.server";

// Admin-only download of the Word course template (?kind=blank for an empty one).
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session?.member || session.expired || session.member.role !== "admin" || session.aal !== "aal2") {
    return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  const kind = request.nextUrl.searchParams.get("kind") === "blank" ? "blank" : "example";
  const body = await buildCourseTemplate(kind);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="platypus-course-template${kind === "blank" ? "-blank" : ""}.docx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
