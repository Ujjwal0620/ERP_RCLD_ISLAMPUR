import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { todayIstDate } from "@/lib/ist-date";
import { employeeHasViewAll, loadEmployeeDayBatches } from "@/lib/employee/day-batches";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (user.role !== "EMPLOYEE" && !employeeHasViewAll(user)) {
      return NextResponse.json({ ok: false, error: "Employee access required." }, { status: 403 });
    }
    const url = new URL(request.url);
    const date = (url.searchParams.get("date") || todayIstDate()).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ ok: false, error: "date=YYYY-MM-DD is required." }, { status: 400 });
    }
    const result = await loadEmployeeDayBatches({ user, date });
    return NextResponse.json(
      { ok: true, today: todayIstDate(), ...result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ ok: false, error: "Permission denied." }, { status: 403 });
    console.error("[api/employee/batches]", { stage: "load", message });
    return NextResponse.json({ ok: false, error: "Unable to load day-wise batches." }, { status: 500 });
  }
}
