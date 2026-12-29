import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import {
  asAttendanceError,
  listBatchAttendanceRows,
  loadAccessibleBatchForAttendance,
  mongoErrorDetail,
  safeAttendanceDate,
  saveBatchAttendance,
} from "@/lib/attendance/batch-student-attendance";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const url = new URL(request.url);
    const date = safeAttendanceDate(url.searchParams.get("date"));
    if (!url.searchParams.get("date")) {
      return NextResponse.json({ error: "date=YYYY-MM-DD is required." }, { status: 400 });
    }
    await connectToDatabase();

    const { batch } = await loadAccessibleBatchForAttendance({ batchId: id, user, requireMarkPermission: true });
    const result = await listBatchAttendanceRows({ batch, date });

    return NextResponse.json({
      ok: true,
      date,
      rows: result.rows,
      saved: result.saved,
      markedByName: result.markedByName,
      subject: result.subject,
      sessionNote: result.sessionNote,
    });
  } catch (error) {
    const known = asAttendanceError(error);
    if (known) return NextResponse.json({ ok: false, error: known.message, code: known.code, detail: known.detail }, { status: known.status });
    const detail = mongoErrorDetail(error);
    console.error("[employee/batches/attendance:get]", { message: error instanceof Error ? error.message : String(error), detail });
    return NextResponse.json({ ok: false, error: "Unable to load batch attendance.", detail: detail || undefined }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    await connectToDatabase();

    const result = await saveBatchAttendance({
      user,
      payload: {
        batchId: id,
        date: String((body as { date?: unknown })?.date || ""),
        subject: String((body as { subject?: unknown })?.subject || ""),
        sessionNote: String((body as { sessionNote?: unknown })?.sessionNote || ""),
        records: Array.isArray((body as { records?: unknown })?.records) ? ((body as { records: unknown[] }).records as Array<Record<string, unknown>>) : [],
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    const known = asAttendanceError(error);
    if (known) {
      console.warn("[employee/batches/attendance:post]", { code: known.code, message: known.message, detail: known.detail });
      return NextResponse.json({ ok: false, error: known.message, code: known.code, detail: known.detail }, { status: known.status });
    }
    const detail = mongoErrorDetail(error);
    console.error("[employee/batches/attendance:post]", { message: error instanceof Error ? error.message : String(error), detail });
    return NextResponse.json(
      { ok: false, error: "Unable to save batch attendance.", detail: detail || undefined, code: "ATTENDANCE_SAVE_FAILED" },
      { status: 500 }
    );
  }
}
