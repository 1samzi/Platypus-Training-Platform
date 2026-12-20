import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { buildAiGuide } from "@/lib/course-ai-guide";

// Admin-only download: instructions for an AI assistant to turn documents into a course template.
export async function GET() {
  const session = await getSession();
  if (!session?.member || session.expired || session.member.role !== "admin" || session.aal !== "aal2") {
    return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  return new NextResponse(buildAiGuide(), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": 'attachment; filename="platypus-course-ai-guide.md"',
      "Cache-Control": "private, no-store",
    },
  });
}
