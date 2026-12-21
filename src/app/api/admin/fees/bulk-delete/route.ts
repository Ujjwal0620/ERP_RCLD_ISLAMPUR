import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { deletePaymentReceipts, type PaymentTarget } from "@/lib/fees/payment-mutation";
import { normalizeStCode } from "@/lib/import/canonical";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

type ReceiptInput = {
  feePaymentId?: unknown;
  planPaymentId?: unknown;
  mrNo?: unknown;
  id?: unknown;
};

/**
 * Delete one or many receipts. Receipts are dual-written to the FeePayment
 * collection and the StudentFee plan, so both copies are removed together by
 * the shared mutation helper (which also backs up every targeted document).
 */
export async function POST(request: Request) {
  try {
    const user = await requirePermission("students.update");
    await connectToDatabase();
    const body = (await request.json().catch(() => ({}))) as {
      stCode?: unknown;
      receipts?: ReceiptInput[];
    };
    const stCode = normalizeStCode(body.stCode);
    const receipts = Array.isArray(body.receipts) ? body.receipts : [];
    if (!receipts.length) {
      return NextResponse.json({ ok: false, error: "NO_RECEIPTS_SELECTED" }, { status: 400 });
    }

    const targets: PaymentTarget[] = receipts.map((row) => ({
      id: row.id,
      feePaymentId: row.feePaymentId,
      planPaymentId: row.planPaymentId,
      mrNo: row.mrNo,
      stCode,
    }));

    const result = await deletePaymentReceipts({
      targets,
      actor: { id: user.id, name: user.name, role: user.role },
    });
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      ok: true,
      deletedFees: result.deleted,
      updatedPlans: result.deleted,
      deletedReceipts: result.deletedReceipts,
      legacyReversals: result.legacyReversals,
      summary: result.summary,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "DELETE_FEE_FAILED";
    console.error("[admin/fees:bulk-delete]", { stage: "bulk-delete", message });
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
