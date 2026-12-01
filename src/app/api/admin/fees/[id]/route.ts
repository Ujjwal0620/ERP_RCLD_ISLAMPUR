import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { recalculateStudentFees } from "@/lib/import/fee-aggregate";
import { parseSafeDate } from "@/lib/import/canonical";
import { normalizeMrNo } from "@/lib/import/canonical-rows";
import FeePayment from "@/models/FeePayment";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

function breakupFromItems(items: Array<Record<string, unknown>>) {
  const breakup = { admissionFee: 0, installment: 0, courseFee: 0, registrationFee: 0, idCardFee: 0, lateFine: 0, labCharge: 0, other: 0 };
  for (const item of items) {
    const amount = Number(item.amount ?? 0);
    const purpose = String(item.purpose ?? item.type ?? "").toLowerCase();
    if (purpose.includes("admission")) breakup.admissionFee += amount;
    else if (purpose.includes("registration")) breakup.registrationFee += amount;
    else if (purpose.includes("id card") || purpose.includes("idcard")) breakup.idCardFee += amount;
    else if (purpose.includes("late")) breakup.lateFine += amount;
    else if (purpose.includes("lab")) breakup.labCharge += amount;
    else if (purpose.includes("installment")) breakup.installment += amount;
    else if (purpose.includes("course") || purpose.includes("tuition")) breakup.courseFee += amount;
    else breakup.other += amount;
  }
  return breakup;
}

export async function PATCH(request: Request, context: Context) {
  try {
    await requirePermission("students.update");
    const id = (await context.params).id;
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const existing = await FeePayment.findById(id).lean();
    if (!existing) return NextResponse.json({ ok: false, error: "PAYMENT_NOT_FOUND" }, { status: 404 });
    const set: Record<string, unknown> = {};
    if (body.amountPaid !== undefined) set.amountPaid = Number(body.amountPaid);
    if (body.mrNo !== undefined) set.mrNo = String(body.mrNo).trim().replace(/\.0+$/, "");
    if (body.course !== undefined) set.course = String(body.course).trim();
    if (body.paymentDate !== undefined) {
      const date = parseSafeDate(body.paymentDate);
      if (!date.date) return NextResponse.json({ ok: false, error: "INVALID_DATE" }, { status: 400 });
      set.paymentDate = date.date;
    }
    if (!Object.keys(set).length) return NextResponse.json({ ok: false, error: "NO_FIELDS" }, { status: 400 });

    const mrNo = body.mrNo !== undefined ? String(set.mrNo) : String(existing.mrNo ?? "");
    const normalizedMrNo = normalizeMrNo(mrNo);
    set.mrNo = mrNo;
    set.normalizedMrNo = normalizedMrNo;
    set.normalizedPaymentKey = `${existing.stCode}|${normalizedMrNo}`;

    if (body.amountPaid !== undefined) {
      const amount = Number(set.amountPaid);
      if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ ok: false, error: "INVALID_AMOUNT" }, { status: 400 });
      const oldItems = Array.isArray(existing.items) ? existing.items : [];
      const oldTotal = oldItems.reduce((sum, item) => sum + Number(item.amount ?? 0), 0);
      if (oldTotal > 0) {
        let allocated = 0;
        const scaled = oldItems.map((item, index) => {
          const nextAmount = index === oldItems.length - 1
            ? Math.round((amount - allocated) * 100) / 100
            : Math.round((Number(item.amount ?? 0) / oldTotal) * amount * 100) / 100;
          allocated += nextAmount;
          return { ...item, amount: Math.max(0, nextAmount) };
        });
        set.items = scaled;
        set.breakup = breakupFromItems(scaled);
      } else {
        const items = [{ purpose: "Installment", type: "Installment", feeBucket: "COURSE_FEE", amount, installmentMonth: "" }];
        set.items = items;
        set.breakup = breakupFromItems(items);
        set.feeBucket = "COURSE_FEE";
      }
    }

    const payment = await FeePayment.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true }).lean();
    if (!payment) return NextResponse.json({ ok: false, error: "PAYMENT_NOT_FOUND" }, { status: 404 });
    await recalculateStudentFees(payment.studentId);
    return NextResponse.json({ ok: true, payment });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UPDATE_FEE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    await requirePermission("students.update");
    const payment = await FeePayment.findByIdAndDelete((await context.params).id).lean();
    if (!payment) return NextResponse.json({ ok: false, error: "PAYMENT_NOT_FOUND" }, { status: 404 });
    await recalculateStudentFees(payment.studentId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "DELETE_FEE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
