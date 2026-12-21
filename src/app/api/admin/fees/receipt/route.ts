import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { normalizeStCode, parseSafeDate } from "@/lib/import/canonical";
import { recalculateStudentFees } from "@/lib/import/fee-aggregate";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";

export const runtime = "nodejs";
export const preferredRegion = "bom1";

const number = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.update");
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const stCode = normalizeStCode(body.stCode);
    const mrNo = String(body.mrNo ?? body.receiptNo ?? "").trim().replace(/\.0+$/, "");
    const date = parseSafeDate(body.paymentDate);
    const breakup = {
      admissionFee: number((body.breakup as Record<string, unknown> | undefined)?.admissionFee ?? body.admissionFee),
      installment: number((body.breakup as Record<string, unknown> | undefined)?.installment ?? body.installment),
      labCharge: number((body.breakup as Record<string, unknown> | undefined)?.labCharge ?? body.labCharge),
      lateFine: number((body.breakup as Record<string, unknown> | undefined)?.lateFine ?? body.lateFine),
      other: number((body.breakup as Record<string, unknown> | undefined)?.other ?? body.other)
    };
    const amountPaid = Object.values(breakup).reduce((sum, value) => sum + value, 0);
    if (!stCode || !mrNo || !date.date || amountPaid <= 0) {
      return NextResponse.json({ ok: false, error: "INVALID_RECEIPT" }, { status: 400 });
    }
    const student = await Student.findOne({ $or: [{ stCode }, { normalizedStCode: stCode }, { studentNumber: stCode }] }).select("_id fullName cleanName course totalFee dueAmount").lean();
    if (!student) return NextResponse.json({ ok: false, error: "STUDENT_NOT_FOUND" }, { status: 404 });

    const payment = await FeePayment.findOneAndUpdate(
      { stCode, mrNo, paymentDate: date.date, amountPaid },
      {
        $set: {
          stCode,
          normalizedStCode: stCode,
          studentId: student._id,
          studentNameClean: String(student.cleanName || student.fullName || ""),
          rawStudentName: String(body.studentName ?? student.fullName ?? ""),
          course: String(body.course || student.course || ""),
          mrNo,
          paymentDate: date.date,
          amountPaid,
          breakup,
          installmentMonth: String(body.installmentMonth ?? "").trim(),
          paymentMode: String(body.paymentMode ?? "Cash").trim(),
          referenceNumber: String(body.referenceNumber ?? "").trim(),
          note: String(body.note ?? "").trim(),
          isMappedToStudent: true,
          source: "MANUAL",
          createdBy: actor.id
        }
      },
      { new: true, upsert: true, runValidators: true }
    ).lean();
    await recalculateStudentFees(student._id);
    return NextResponse.json({
      ok: true,
      payment,
      totals: { totalFee: Number(student.totalFee ?? 0), dueAmount: Number(student.dueAmount ?? 0) }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "RECEIPT_SAVE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
