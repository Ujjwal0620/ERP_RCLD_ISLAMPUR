import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { recalculateStudentFees } from "@/lib/import/fee-aggregate";
import { normalizeStCode, parseSafeDate } from "@/lib/import/canonical";
import { normalizeMrNo } from "@/lib/import/canonical-rows";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.update");
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const stCode = normalizeStCode(body.stCode);
    const mrNo = String(body.mrNo ?? "").trim().replace(/\.0+$/, "");
    const amountPaid = Number(body.amountPaid);
    const date = parseSafeDate(body.paymentDate);
    if (!stCode || !mrNo || !Number.isFinite(amountPaid) || amountPaid <= 0 || !date.date) {
      return NextResponse.json({ ok: false, error: "INVALID_PAYMENT" }, { status: 400 });
    }
    const student = await Student.findOne({ stCode }).select("_id course").lean();
    if (!student) return NextResponse.json({ ok: false, error: "STUDENT_NOT_FOUND" }, { status: 404 });

    const normalizedMrNo = normalizeMrNo(mrNo);
    const normalizedPaymentKey = `${stCode}|${normalizedMrNo}`;
    const items = [{ purpose: "Installment", type: "Installment", feeBucket: "COURSE_FEE" as const, amount: amountPaid, installmentMonth: String(body.installmentMonth ?? "") }];
    const payment = await FeePayment.findOneAndUpdate(
      {
        $or: [
          { normalizedPaymentKey },
          { stCode, normalizedMrNo },
          { stCode, mrNo, paymentDate: date.date, amountPaid }
        ]
      },
      {
        $set: {
          stCode,
          normalizedStCode: stCode,
          studentId: student._id,
          studentNameClean: String(body.studentName ?? student.course ?? stCode),
          rawStudentName: String(body.studentName ?? ""),
          course: String(body.course || student.course || ""),
          amountPaid,
          mrNo,
          normalizedMrNo,
          normalizedPaymentKey,
          paymentDate: date.date,
          isMappedToStudent: true,
          source: "MANUAL",
          feeBucket: "COURSE_FEE",
          items,
          breakup: { admissionFee: 0, installment: amountPaid, courseFee: 0, registrationFee: 0, idCardFee: 0, lateFine: 0, labCharge: 0, other: 0 },
          installmentMonth: String(body.installmentMonth ?? ""),
          createdBy: actor.id
        }
      },
      { new: true, upsert: true, runValidators: true }
    ).lean();
    await recalculateStudentFees(student._id);
    return NextResponse.json({ ok: true, payment });
  } catch (error) {
    const message = error instanceof Error ? error.message : "ADD_FEE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
