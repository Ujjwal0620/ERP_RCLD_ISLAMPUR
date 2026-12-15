import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { extractNormalizedStCode } from "@/lib/import/canonical";
import { normalizeFeeStCode } from "@/lib/fees/student-fee-summary";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";

export const runtime = "nodejs";

type Body = {
  mode?: string;
  stCodes?: string[];
  feeOnly?: boolean;
  feeCodes?: string[];
  matchedFeeRows?: number;
  skippedFeeRows?: number;
  duplicateStudents?: number;
};

type StudentCodes = { stCode?: string | null; normalizedStCode?: string | null; studentNumber?: string | null; fullName?: string | null; studentName?: string | null };

export async function POST(request: Request) {
  try {
    await requirePermission("students.create");
    const body = await request.json().catch(() => ({})) as Body;
    const mode = body.mode === "SYNC" ? "SYNC" : "UPSERT";
    const stCodes = [...new Set((body.stCodes ?? []).map(String).filter(Boolean))];
    const feeOnly = body.feeOnly === true;
    await connectToDatabase();

    const matchedFeeRows = Math.max(0, Number(body.matchedFeeRows ?? 0) || 0);
    const skippedFeeRows = Math.max(0, Number(body.skippedFeeRows ?? 0) || 0);
    const duplicateStudents = Math.max(0, Number(body.duplicateStudents ?? 0) || 0);

    // A "STUDENT PAYMENT LIST" workbook has no student master sheet. Its rows
    // are matched to existing students by St_Code, so the numeric preflight has
    // to check the payment codes instead of guessing at "new students".
    if (feeOnly) {
      const feeCodes = [...new Set((body.feeCodes ?? stCodes).map(String).filter(Boolean))];
      if (!feeCodes.length) {
        return NextResponse.json({
          ok: true, mode, feeOnly: true, totalStudents: 0, existingStudents: 0, newStudents: 0,
          duplicateStudents, matchedFeeRows, skippedFeeRows, staleStudents: 0, staleFees: 0,
          matchedFeeCodes: 0, unmatchedFeeCodes: [] as string[]
        });
      }
      const students = await Student.find({
        $or: [
          { stCode: { $in: feeCodes } },
          { normalizedStCode: { $in: feeCodes } },
          { studentNumber: { $in: feeCodes } }
        ]
      }).select("stCode normalizedStCode studentNumber fullName studentName").lean<StudentCodes[]>();

      const wanted = new Set(feeCodes.map((code) => normalizeFeeStCode(code)));
      const matched = new Set<string>();
      for (const student of students) {
        const code = extractNormalizedStCode(
          student.stCode || student.normalizedStCode || student.studentNumber,
          student.fullName || student.studentName
        );
        const normalized = normalizeFeeStCode(code);
        if (normalized && wanted.has(normalized)) matched.add(normalized);
      }
      const unmatchedFeeCodes = [...wanted].filter((code) => !matched.has(code));

      return NextResponse.json({
        ok: true,
        mode,
        feeOnly: true,
        totalStudents: 0,
        existingStudents: 0,
        newStudents: 0,
        duplicateStudents,
        matchedFeeRows,
        skippedFeeRows,
        staleStudents: 0,
        staleFees: 0,
        matchedFeeCodes: matched.size,
        unmatchedFeeCodes
      });
    }

    if (!stCodes.length) {
      return NextResponse.json({
        ok: true,
        mode,
        feeOnly: false,
        totalStudents: 0,
        existingStudents: 0,
        newStudents: 0,
        duplicateStudents,
        matchedFeeRows,
        skippedFeeRows,
        staleStudents: 0,
        staleFees: 0,
        matchedFeeCodes: 0,
        unmatchedFeeCodes: [] as string[]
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
      feeOnly: false,
      totalStudents: stCodes.length,
      existingStudents,
      newStudents: Math.max(0, stCodes.length - existingStudents),
      duplicateStudents,
      matchedFeeRows,
      skippedFeeRows,
      staleStudents,
      staleFees,
      matchedFeeCodes: 0,
      unmatchedFeeCodes: [] as string[]
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "PREFLIGHT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
