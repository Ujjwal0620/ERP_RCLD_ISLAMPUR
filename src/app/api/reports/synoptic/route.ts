import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { loadSynopticReport } from "@/lib/reports/synoptic-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    const url = new URL(request.url);
    const report = await loadSynopticReport({
      mode: url.searchParams.get("mode"),
      date: url.searchParams.get("date"),
      month: url.searchParams.get("month"),
      year: url.searchParams.get("year"),
      asOfDate: url.searchParams.get("asOfDate"),
      batchType: (url.searchParams.get("batchType") as "all" | "diploma" | "coding" | null) || "all",
      faculty: url.searchParams.get("faculty"),
    });
    return NextResponse.json({ ok: true, report }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SYNOPTIC_REPORT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    if (status === 500) console.error("[reports/synoptic]", { message });
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
