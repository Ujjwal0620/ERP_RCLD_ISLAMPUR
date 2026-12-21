import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { recalculateStudentFees } from "@/lib/import/fee-aggregate";
import { normalizeStCode, parseSafeDate } from "@/lib/import/canonical";
import { buildFeePaymentFields, normalizePaymentMode } from "@/lib/fees/fee-ledger";
import { normalizeReceiptNo } from "@/lib/fees/student-fee-summary";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.update");
    await connectToDatabase();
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

    const normalizedMrNo = normalizeReceiptNo(mrNo);
    const normalizedPaymentKey = `${stCode}|${normalizedMrNo}`;
    const fields = buildFeePaymentFields({
      admissionFee: body.admissionFee,
      installmentFee: body.installmentFee,
      otherFees: body.otherFees,
      amountPaid,
      paymentDate: date.date,
      paymentMode: body.paymentMode,
      installmentMonth: body.installmentMonth,
      items: body.items,
      legacyFallback: "installment",
    });
    if (!fields.isBalanced) {
      return NextResponse.json({ ok: false, error: "FEE_AMOUNT_MISMATCH" }, { status: 400 });
    }
    const payment = await FeePayment.findOneAndUpdate(
      {
        $or: [
          { normalizedPaymentKey },
          { stCode, normalizedMrNo },
          // Legacy rows created before `normalizedMrNo` existed still use the
          // same MR No. Match on it instead of date+amount so an unrelated
          // receipt with the same date/amount is never overwritten.
          { stCode, mrNo },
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
          financialYear: fields.financialYear,
          paymentDate: date.date,
          paymentDateKey: fields.paymentDateKey,
          isMappedToStudent: true,
          source: "MANUAL",
          feeBucket: fields.feeBucket,
          admissionFee: fields.admissionFee,
          installmentFee: fields.installmentFee,
          mainFeeTotal: fields.mainFeeTotal,
          otherFees: fields.otherFees,
          otherFeesTotal: fields.otherFeesTotal,
          lateFinePaid: fields.lateFinePaid,
          lateFineMonthsPaid: Array.isArray(body.lateFineMonthsPaid)
            ? (body.lateFineMonthsPaid as unknown[])
                .map((month) => String(month))
                .filter((month) => /^\d{4}-\d{2}$/.test(month))
            : [],
          paidMonths: Array.isArray(body.paidMonths)
            ? (body.paidMonths as unknown[])
                .map((month) => String(month))
                .filter((month) => /^\d{4}-\d{2}$/.test(month))
            : [],
          transactionId: String(body.transactionId ?? body.utr ?? "").trim(),
          registrationFee: fields.otherFees.registrationFee,
          amtPaid: fields.amtPaid,
          totalAmount: fields.totalAmount,
          items: fields.items,
          breakup: fields.breakup,
          installmentMonth: String(body.installmentMonth ?? ""),
          paymentMode: normalizePaymentMode(body.paymentMode),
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
