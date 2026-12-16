import { AuthorizationError, assertAdmin } from "@/lib/auth";
import { loadReport } from "@/lib/report.server";
import { filterReport, toCsv } from "@/lib/report";

export async function GET(request: Request) {
  try {
    await assertAdmin();
  } catch (e) {
    if (e instanceof AuthorizationError) return new Response("Forbidden", { status: 403 });
    throw e;
  }
  const sp = new URL(request.url).searchParams;
  const { rows, failed } = await loadReport();
  if (failed) return new Response("Could not build the report", { status: 500 });
  const filtered = filterReport(rows, { role: sp.get("role") ?? "", cohort: sp.get("cohort") ?? "", status: sp.get("status") ?? "" });
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton" }).format(new Date());
  return new Response(toCsv(filtered), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="academy-report-${date}.csv"`,
      "cache-control": "no-store",
    },
  });
}
