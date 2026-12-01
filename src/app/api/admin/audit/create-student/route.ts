import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { cleanStudentName, normalizeStCode } from "@/lib/import/canonical";
import FeePayment from "@/models/FeePayment";
import ImportConflict from "@/models/ImportConflict";
import Student from "@/models/Student";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.create");
    const body = await request.json().catch(() => ({})) as { stCode?: string; name?: string; course?: string };
    const stCode = normalizeStCode(body.stCode);
    if (!stCode) return NextResponse.json({ ok: false, error: "MISSING_ST_CODE" }, { status: 400 });
    const existing = await Student.findOne({ $or: [{ stCode }, { normalizedStCode: stCode }, { studentNumber: stCode }] }).select("_id").lean();
    if (existing) return NextResponse.json({ ok: false, error: "STUDENT_ALREADY_EXISTS" }, { status: 409 });

    const feeRows = await FeePayment.find({ stCode, isMappedToStudent: false }).sort({ paymentDate: 1 }).lean();
    const name = cleanStudentName(body.name || feeRows[0]?.studentNameClean || stCode, stCode);
    const course = String(body.course || feeRows[0]?.course || "").trim().toUpperCase();
    const student = await Student.create({
      stCode,
      stCodeNumeric: Number(stCode.replace(/[^0-9]/g, "")) || 0,
      normalizedStCode: stCode,
      currentStCode: stCode,
      studentNumber: stCode,
      studentCode: stCode,
      fullName: name,
      studentName: name,
      applicantName: name,
      cleanName: name,
      rawName: body.name || name,
      course,
      courseName: course,
      currentCourse: course,
      source: "ORPHAN_FEE_AUDIT",
      createdBy: actor.id,
      dataIssues: ["NO_FEES_MAPPED"]
    });

    if (feeRows.length) {
      await FeePayment.updateMany(
        { stCode, isMappedToStudent: false },
        { $set: { studentId: student._id, isMappedToStudent: true } }
      );
      const total = feeRows.reduce((sum, fee) => sum + Number(fee.amountPaid ?? 0), 0);
      await Student.updateOne(
        { _id: student._id },
        { $set: { totalFeesPaid: total, totalPaid: total, feePaymentsCount: feeRows.length, lastPaymentDate: feeRows[feeRows.length - 1]?.paymentDate ?? null, hasFeesMapped: true, feeStatus: "PAID" } }
      );
      await ImportConflict.updateMany({ kind: "ORPHAN_FEE", stCode, status: "OPEN" }, { $set: { status: "RESOLVED", resolutionNote: `Student profile created for ${stCode}`, resolvedBy: actor.id, resolvedAt: new Date() } });
    }

    return NextResponse.json({ ok: true, studentId: String(student._id), linkedFees: feeRows.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "CREATE_STUDENT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
