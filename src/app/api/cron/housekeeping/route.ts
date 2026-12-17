import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { removeObjects } from "@/lib/files.server";

export const dynamic = "force-dynamic";

function authorized(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || secret.length < 32) return false;
  const want = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(given);
  return got.length === want.length && timingSafeEqual(got, want);
}

// Runs once a day (vercel.json). Touching the database keeps a free Supabase project from
// pausing after a quiet week, and the same pass clears unfinished uploads and stored objects
// nothing points to any more.
export async function GET(request: NextRequest) {
  if (!authorized(request)) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await createAdminClient().rpc("storage_housekeeping");
  if (error) return NextResponse.json({ ok: false }, { status: 500 });
  const paths = (data ?? []) as string[];
  await removeObjects(paths);
  return NextResponse.json({ ok: true, removed: paths.length }, { headers: { "Cache-Control": "no-store" } });
}
