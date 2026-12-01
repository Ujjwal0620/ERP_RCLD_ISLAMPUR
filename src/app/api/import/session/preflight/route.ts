import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";

export const runtime = "nodejs";

type Body = {
  mode?: string;
  stCodes?: string[];
  matchedFeeRows?: number;
  skippedFeeRows?: number;
  duplicateStudents?: number;
};

export async function POST(request: Request) {
  try {
    await requirePermission("students.create");
    const body = await request.json().catch(() => ({})) as Body;
    const mode = body.mode === "SYNC" ? "SYNC" : "UPSERT";
    const stCodes = [...new Set((body.stCodes ?? []).map(String).filter(Boolean))];
    await connectToDatabase();

    const matchedFeeRows = Math.max(0, Number(body.matchedFeeRows ?? 0) || 0);
    const skippedFeeRows = Math.max(0, Number(body.skippedFeeRows ?? 0) || 0);
    const duplicateStudents = Math.max(0, Number(body.duplicateStudents ?? 0) || 0);
    if (!stCodes.length) {
      return NextResponse.json({
        ok: true,
        mode,
        totalStudents: 0,
        existingStudents: 0,
        newStudents: 0,
        duplicateStudents,
        matchedFeeRows,
        skippedFeeRows,
        staleStudents: 0,
        staleFees: 0
      });
    }

    const [existingStudents, staleStudents, staleFees] = await Promise.all([
      Student.countDocuments({ stCode: { $in: stCodes } }),
      Student.countDocuments({ $nor: [{ stCode: { $in: stCodes } }, { normalizedStCode: { $in: stCodes } }, { studentNumber: { $in: stCodes } }] }),
      FeePayment.countDocuments({ $or: [
          { stCode: { $nin: stCodes } },
          { normalizedStCode: { $nin: stCodes } }
        ] })
    ]);

    return NextResponse.json({
      ok: true,
      mode,
      totalStudents: stCodes.length,
      existingStudents,
      newStudents: Math.max(0, stCodes.length - existingStudents),
      duplicateStudents,
      matchedFeeRows,
      skippedFeeRows,
      staleStudents,
      staleFees
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "PREFLIGHT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
