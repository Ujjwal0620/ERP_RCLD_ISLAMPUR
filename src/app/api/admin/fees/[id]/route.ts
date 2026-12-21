import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { deletePaymentReceipts, updatePaymentReceipt } from "@/lib/fees/payment-mutation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

type Context = { params: Promise<{ id: string }> };

/**
 * Edit a single fee receipt. The id may be a `FeePayment` document id or a
 * `StudentFee.payments[]` subdocument id; both copies are updated together.
 */
export async function PATCH(request: Request, context: Context) {
  try {
    await requirePermission("students.update");
    await connectToDatabase();
    const id = (await context.params).id;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await updatePaymentReceipt({ id, body });
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, payment: result.payment, summary: result.summary });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UPDATE_FEE_FAILED";
    console.error("[admin/fees:update]", { stage: "update", message });
    const status =
      message === "UNAUTHENTICATED"
        ? 401
        : message === "FORBIDDEN"
          ? 403
          : message.includes("E11000")
            ? 409
            : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

/** PUT is an alias so clients never receive 405 on an edit. */
export async function PUT(request: Request, context: Context) {
  return PATCH(request, context);
}

/** Delete a single fee receipt from BOTH `FeePayment` and `StudentFee.payments[]`. */
export async function DELETE(_request: Request, context: Context) {
  try {
    const user = await requirePermission("students.update");
    await connectToDatabase();
    const id = (await context.params).id;
    const result = await deletePaymentReceipts({
      targets: [{ id }],
      actor: { id: user.id, name: user.name, role: user.role },
    });
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      ok: true,
      deleted: result.deleted,
      deletedReceipts: result.deletedReceipts,
      summary: result.summary,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "DELETE_FEE_FAILED";
    console.error("[admin/fees:delete]", { stage: "delete", message });
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
