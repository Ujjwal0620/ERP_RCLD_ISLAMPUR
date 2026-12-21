import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import {
  loadDailyReport,
  ReportValidationError,
} from "@/lib/reports/admission-payment-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

/**
 * Read-only day-wise / date-range report. Every boundary is resolved in IST
 * inside the shared report module, so this route never touches UTC midnight.
 */
export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    const url = new URL(request.url);
    const report = await loadDailyReport({
      mode: url.searchParams.get("mode"),
      date: url.searchParams.get("date"),
      startDate: url.searchParams.get("startDate"),
      endDate: url.searchParams.get("endDate"),
      course: url.searchParams.get("course"),
      paymentMode: url.searchParams.get("paymentMode"),
      search: url.searchParams.get("search"),
    });
    return NextResponse.json({ ok: true, ...report }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "REPORT_FAILED";
    const status =
      message === "UNAUTHENTICATED"
        ? 401
        : message === "FORBIDDEN"
          ? 403
          : error instanceof ReportValidationError
            ? 400
            : 500;
    if (status === 500) {
      console.error("[dashboard/daily-report]", {
        stage: "load",
        message,
      });
    }
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
