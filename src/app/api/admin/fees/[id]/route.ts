import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { writeDeletionBackup } from "@/lib/data-safety";
import { recalculateStudentFees } from "@/lib/import/fee-aggregate";
import { parseSafeDate } from "@/lib/import/canonical";
import { normalizeMrNo } from "@/lib/import/canonical-rows";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
import FeePayment from "@/models/FeePayment";
import StudentFee from "@/models/StudentFee";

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
    if (body.amountPaid !== undefined) {
      const amount = Number(body.amountPaid);
      if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ ok: false, error: "INVALID_AMOUNT" }, { status: 400 });
      set.amountPaid = amount;
    }
    if (body.mrNo !== undefined) set.mrNo = String(body.mrNo).trim().replace(/\.0+$/, "");
    if (body.course !== undefined) set.course = String(body.course).trim();
    if (body.paymentMode !== undefined || body.paymentMethod !== undefined) {
      const mode = String(body.paymentMode ?? body.paymentMethod ?? "").trim().toUpperCase();
      if (mode) set.paymentMode = mode === "ONLINE" ? "ONLINE" : "CASH";
    }
    if (body.referenceNumber !== undefined || body.transactionId !== undefined || body.utr !== undefined) {
      const ref = String(body.referenceNumber ?? body.transactionId ?? body.utr ?? "").trim();
      set.referenceNumber = ref;
      set.transactionId = ref;
    }
    if (body.note !== undefined) set.note = String(body.note ?? "");
    if (body.installmentMonth !== undefined) set.installmentMonth = String(body.installmentMonth ?? "");
    if (body.paidMonths !== undefined && Array.isArray(body.paidMonths)) {
      set.paidMonths = (body.paidMonths as unknown[]).map((m) => String(m)).filter((m) => /^\d{4}-\d{2}$/.test(m));
    }
    if (body.paymentDate !== undefined) {
      const date = parseSafeDate(body.paymentDate);
      if (!date.date) return NextResponse.json({ ok: false, error: "INVALID_DATE" }, { status: 400 });
      set.paymentDate = date.date;
    }
    if (!Object.keys(set).length) return NextResponse.json({ ok: false, error: "NO_FIELDS" }, { status: 400 });

    const mrNo = body.mrNo !== undefined ? String(set.mrNo) : String(existing.mrNo ?? "");
    if (!mrNo.trim()) return NextResponse.json({ ok: false, error: "MR_NUMBER_REQUIRED" }, { status: 400 });
    const normalizedMrNo = normalizeMrNo(mrNo);
    set.mrNo = mrNo;
    set.normalizedMrNo = normalizedMrNo;
    set.normalizedPaymentKey = `${existing.stCode}|${normalizedMrNo}`;

    if (body.mrNo !== undefined && normalizedMrNo !== normalizeMrNo(existing.mrNo)) {
      const duplicate = await FeePayment.exists({
        _id: { $ne: existing._id },
        $or: [
          { normalizedPaymentKey: set.normalizedPaymentKey },
          {
            normalizedStCode: existing.normalizedStCode || existing.stCode,
            normalizedMrNo,
          },
        ],
      });
      if (duplicate) {
        return NextResponse.json({
          ok: false,
          error: "Another receipt already uses this MR number.",
        }, { status: 409 });
      }
    }

    if (body.amountPaid !== undefined) {
      const amount = Number(set.amountPaid);
      const oldItems = Array.isArray(existing.items) ? existing.items : [];
      const oldTotal = oldItems.reduce((sum, item) => sum + Number(item.amount ?? 0), 0);
      if (oldItems.length > 0 && oldTotal > 0) {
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
        set.totalAmount = amount;
        set.amtPaid = amount;
      } else {
        const items = [{ purpose: "Installment", type: "Installment", feeBucket: "COURSE_FEE", amount, installmentMonth: String(body.installmentMonth ?? existing.installmentMonth ?? "") }];
        set.items = items;
        set.breakup = breakupFromItems(items);
        set.feeBucket = "COURSE_FEE";
        set.totalAmount = amount;
        set.amtPaid = amount;
        set.installmentFee = amount;
        set.mainFeeTotal = amount;
      }
    }

    const payment = await FeePayment.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true }).lean();
    if (!payment) return NextResponse.json({ ok: false, error: "PAYMENT_NOT_FOUND" }, { status: 404 });

    // The ledger merges FeePayment and the StudentFee plan and prefers the plan
    // copy, so an edited receipt must be updated in both stores. The plan copy
    // is matched by its previous MR number before the new values are applied.
    const previousNormalizedMrNo = normalizeMrNo(existing.mrNo);
    const plans = previousNormalizedMrNo ? await StudentFee.find({
      $or: [
        { studentId: payment.studentId },
        ...(payment.stCode ? [{ stCode: payment.stCode }] : []),
        ...(payment.normalizedStCode ? [{ normalizedStCode: payment.normalizedStCode }] : []),
      ],
    })
      .select("payments")
      .lean()
      : [];
    for (const plan of plans) {
      const payments = (Array.isArray(plan.payments) ? plan.payments : []).map((entry) => ({ ...entry })) as Array<Record<string, unknown>>;
      let touched = false;
      for (const entry of payments) {
        const entryMr = normalizeMrNo(entry.normalizedMrNo || entry.receiptNo);
        if (entryMr !== previousNormalizedMrNo) continue;
        entry.receiptNo = mrNo;
        entry.normalizedMrNo = normalizedMrNo;
        if (body.paymentDate !== undefined) entry.paymentDate = set.paymentDate;
        if (body.amountPaid !== undefined) {
          entry.totalAmount = Number(set.amountPaid);
          if (Array.isArray(set.items)) entry.items = set.items;
        }
        if (body.paymentMode !== undefined || body.paymentMethod !== undefined) entry.paymentMethod = String(set.paymentMode ?? entry.paymentMethod ?? "CASH");
        if (body.referenceNumber !== undefined || body.transactionId !== undefined || body.utr !== undefined) {
          entry.referenceNumber = String(set.referenceNumber ?? "");
          entry.transactionId = String(set.transactionId ?? "");
        }
        if (body.note !== undefined) entry.note = String(set.note ?? "");
        if (body.installmentMonth !== undefined) entry.installmentMonth = String(set.installmentMonth ?? "");
        if (body.paidMonths !== undefined && Array.isArray(body.paidMonths)) entry.paidMonths = set.paidMonths;
        touched = true;
      }
      if (touched) {
        await StudentFee.updateOne({ _id: plan._id }, { $set: { payments } }).catch(() => undefined);
      }
    }

    await recalculateStudentFees(payment.studentId);
    return NextResponse.json({ ok: true, payment });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UPDATE_FEE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function PUT(request: Request, context: Context) {
  return PATCH(request, context);
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const user = await requirePermission("students.update");
    const id = (await context.params).id;
    const payment = await FeePayment.findById(id).lean();
    if (!payment) return NextResponse.json({ ok: false, error: "PAYMENT_NOT_FOUND" }, { status: 404 });

    // Manual receipts are mirrored on the StudentFee plan; remove that copy too
    // so a deleted receipt does not come back from the other store.
    const normalizedMrNo = normalizeMrNo(payment.mrNo);
    const planFilter = {
      $or: [
        { stCode: payment.stCode },
        { normalizedStCode: payment.normalizedStCode },
        { studentId: payment.studentId },
      ],
    };
    const ledgerFilter = payment.studentId && payment.mrNo
      ? {
          studentId: payment.studentId,
          receiptNumber: { $in: [String(payment.mrNo), normalizedMrNo] },
        }
      : null;

    // Snapshot the receipt and its mirrored copies before removing anything.
    const [planDocs, ledgerDocs] = await Promise.all([
      StudentFee.find(planFilter).lean(),
      ledgerFilter
        ? FeeLedgerEntry.find(ledgerFilter).lean()
        : Promise.resolve([]),
    ]);
    await writeDeletionBackup({
      area: "fee-receipt",
      requestedBy: user.id,
      filters: { feePaymentId: id, mrNo: payment.mrNo, normalizedMrNo },
      documents: {
        feePayments: [payment],
        studentFeePlans: planDocs,
        legacyLedgerEntries: ledgerDocs,
      },
    });

    await FeePayment.findByIdAndDelete(id);
    await StudentFee.updateMany(planFilter, {
      $pull: {
        payments: {
          $or: [
            { normalizedMrNo },
            { receiptNo: String(payment.mrNo ?? "") },
          ],
        },
      },
    });
    // Drop the matching legacy ledger row too, otherwise the deleted receipt
    // would still be listed under the profile's legacy entries.
    if (ledgerFilter) {
      await FeeLedgerEntry.collection.deleteMany(ledgerFilter);
    }
    await recalculateStudentFees(payment.studentId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "DELETE_FEE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
