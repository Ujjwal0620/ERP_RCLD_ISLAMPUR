import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import {
  asAttendanceError,
  listBatchAttendanceRows,
  loadAccessibleBatchForAttendance,
  mongoErrorDetail,
  safeAttendanceDate,
  saveBatchAttendance,
} from "@/lib/attendance/batch-student-attendance";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("courses.manage");
    const { id } = await params;
    const url = new URL(request.url);
    const requestedDate = (url.searchParams.get("date") || "").trim();
    await connectToDatabase();

    // Admin route keeps legacy behavior: if no valid date is given, show today's sheet.
    const date = requestedDate ? safeAttendanceDate(requestedDate) : safeAttendanceDate(new Date().toISOString().slice(0, 10));
    const { batch } = await loadAccessibleBatchForAttendance({ batchId: id, user: actor, requireMarkPermission: true });
    const result = await listBatchAttendanceRows({ batch, date });

    return NextResponse.json({
      ok: true,
      batch: { id: String(batch._id || ""), code: String(batch.code || batch.batchCode || ""), name: String(batch.name || "") },
      date,
      subject: result.subject,
      sessionNote: result.sessionNote,
      rows: result.rows,
      saved: result.saved,
      markedByName: result.markedByName,
      // Backward-compatible shape for older admin UI consumers.
      students: result.rows.map((r) => ({
        id: r.studentId,
        studentId: r.studentId,
        name: r.name,
        stCode: r.stCode,
        mobile: r.mobile,
        status: r.status,
        remark: r.remark,
      })),
    });
  } catch (error) {
    const known = asAttendanceError(error);
    if (known) return NextResponse.json({ ok: false, error: known.message, code: known.code, detail: known.detail }, { status: known.status });
    const detail = mongoErrorDetail(error);
    console.error("[batches/attendance:get]", { message: error instanceof Error ? error.message : String(error), detail });
    return NextResponse.json({ ok: false, error: "Unable to load attendance.", detail: detail || undefined }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("courses.manage");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    await connectToDatabase();

    const result = await saveBatchAttendance({
      user: actor,
      payload: {
        batchId: id,
        date: String((body as { date?: unknown })?.date || ""),
        subject: String((body as { subject?: unknown })?.subject || ""),
        sessionNote: String((body as { sessionNote?: unknown })?.sessionNote || ""),
        records: Array.isArray((body as { records?: unknown })?.records) ? ((body as { records: unknown[] }).records as Array<Record<string, unknown>>) : [],
      },
    });

    return NextResponse.json({ ...result, id: result.id || result.batchId });
  } catch (error) {
    const known = asAttendanceError(error);
    if (known) {
      console.warn("[batches/attendance:post]", { code: known.code, message: known.message, detail: known.detail });
      return NextResponse.json({ ok: false, error: known.message, code: known.code, detail: known.detail }, { status: known.status });
    }
    const detail = mongoErrorDetail(error);
    console.error("[batches/attendance:post]", { message: error instanceof Error ? error.message : String(error), detail });
    return NextResponse.json({ ok: false, error: "Unable to save attendance.", detail: detail || undefined, code: "ATTENDANCE_SAVE_FAILED" }, { status: 500 });
  }
}
