import { NextResponse } from "next/server";
import { requireUser, requirePermission } from "@/lib/auth";
import { loadDailyStudentSummary } from "@/lib/reports/daily-student-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (user.role !== "EMPLOYEE") await requirePermission("reports.daily");
    const date = new URL(request.url).searchParams.get("date");
    const report = await loadDailyStudentSummary({ date, user });
    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ ok: false, error: "Permission denied." }, { status: 403 });
    if (message.includes("Invalid IST date")) return NextResponse.json({ ok: false, error: message }, { status: 400 });
    console.error("[reports/daily-student-summary]", { stage: "load", message });
    return NextResponse.json({ ok: false, error: "Unable to load daily student report." }, { status: 500 });
  }
}
