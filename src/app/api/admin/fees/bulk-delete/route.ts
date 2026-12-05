import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { recalculateStudentFees } from "@/lib/import/fee-aggregate";
import { normalizeStCode } from "@/lib/import/canonical";
import { normalizeReceiptNo } from "@/lib/fees/student-fee-summary";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";

export const runtime = "nodejs";

type ReceiptInput = {
  feePaymentId?: unknown;
  planPaymentId?: unknown;
  mrNo?: unknown;
};

/**
 * Delete one or many receipts. Receipts are dual-written to the FeePayment
 * collection and the StudentFee plan, so both copies must be removed together
 * or the deleted receipt reappears from the other store.
 */
export async function POST(request: Request) {
  try {
    await requirePermission("students.update");
    const body = (await request.json().catch(() => ({}))) as {
      stCode?: unknown;
      receipts?: ReceiptInput[];
    };
    const stCode = normalizeStCode(body.stCode);
    const receipts = Array.isArray(body.receipts) ? body.receipts : [];
    if (!stCode || !receipts.length) {
      return NextResponse.json(
        { ok: false, error: "NO_RECEIPTS_SELECTED" },
        { status: 400 },
      );
    }
    await connectToDatabase();

    const feeIds = receipts
      .map((row) => String(row.feePaymentId ?? ""))
      .filter((id) => mongoose.isValidObjectId(id));
    const planIds = receipts
      .map((row) => String(row.planPaymentId ?? ""))
      .filter((id) => mongoose.isValidObjectId(id));
    const mrNos = [
      ...new Set(
        receipts.map((row) => normalizeReceiptNo(row.mrNo)).filter(Boolean),
      ),
    ];
    const rawMrNos = [
      ...new Set(
        receipts.map((row) => String(row.mrNo ?? "").trim()).filter(Boolean),
      ),
    ];

    const student = await Student.findOne({
      $or: [
        { stCode },
        { normalizedStCode: stCode },
        { studentNumber: stCode },
      ],
    })
      .select("_id")
      .lean();

    const feeFilters: Record<string, unknown>[] = [];
    if (feeIds.length) feeFilters.push({ _id: { $in: feeIds } });
    if (mrNos.length)
      feeFilters.push(
        { stCode, normalizedMrNo: { $in: mrNos } },
        { normalizedStCode: stCode, normalizedMrNo: { $in: mrNos } },
      );
    const feeResult = feeFilters.length
      ? await FeePayment.deleteMany({ $or: feeFilters })
      : { deletedCount: 0 };

    const planConditions: Record<string, unknown>[] = [];
    if (planIds.length) planConditions.push({ _id: { $in: planIds } });
    if (mrNos.length) planConditions.push({ normalizedMrNo: { $in: mrNos } });
    if (rawMrNos.length) planConditions.push({ receiptNo: { $in: rawMrNos } });

    const planResult = planConditions.length
      ? await StudentFee.updateMany(
          {
            $or: [
              { stCode },
              { normalizedStCode: stCode },
              ...(student ? [{ studentId: student._id }] : []),
            ],
          },
          { $pull: { payments: { $or: planConditions } } },
        )
      : { modifiedCount: 0 };

    // Imported receipts are mirrored in the legacy ledger as well. Remove
    // those rows so a deleted receipt cannot reappear in the ledger list.
    let legacyDeleted = 0;
    if (student && (rawMrNos.length || mrNos.length)) {
      const legacyResult = await FeeLedgerEntry.collection.deleteMany({
        studentId: student._id,
        receiptNumber: { $in: [...new Set([...rawMrNos, ...mrNos])] },
      });
      legacyDeleted = legacyResult.deletedCount ?? 0;
    }

    if (student) await recalculateStudentFees(student._id);

    return NextResponse.json({
      ok: true,
      deletedFees: feeResult.deletedCount ?? 0,
      updatedPlans: planResult.modifiedCount ?? 0,
      deletedLegacyEntries: legacyDeleted,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "DELETE_FEE_FAILED";
    const status =
      message === "UNAUTHENTICATED"
        ? 401
        : message === "FORBIDDEN"
          ? 403
          : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
