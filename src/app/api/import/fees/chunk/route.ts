import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { ensureCanonicalIndexes } from "@/lib/ensure-indexes";
import { extractNormalizedStCode } from "@/lib/import/canonical";
import { buildFeeUpsertOperations, dedupeFeeRows, feeKey, normalizeFeeRow, normalizeMrNo, type NormalizedFee, type RawFeeRow } from "@/lib/import/canonical-rows";
import { normalizeFeeStCode, normalizeReceiptNo } from "@/lib/fees/student-fee-summary";
import FeePayment from "@/models/FeePayment";
import ImportConflict from "@/models/ImportConflict";
import ImportSession from "@/models/ImportSession";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";

export const runtime = "nodejs";
export const preferredRegion = "bom1";
export const maxDuration = 300;

const FEE_CORE_FIELDS = [
  "stCode", "normalizedStCode", "mrNo", "normalizedMrNo", "normalizedPaymentKey", "financialYear", "paymentDate",
  "amountPaid", "admissionFee", "installmentFee", "mainFeeTotal", "otherFees", "otherFeesTotal",
  "feeBucket", "items", "breakup", "paymentMode", "transactionId", "referenceNumber",
  "course", "studentId", "isMappedToStudent", "studentNameClean", "rawStudentName"
];

function comparable(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return JSON.stringify(value.map((item) => comparable(item)));
  if (value && typeof value === "object") {
    return JSON.stringify(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, comparable(item)]));
  }
  return JSON.stringify(value ?? null);
}

function feeChanged(existing: Record<string, unknown>, next: Record<string, unknown>, studentId: unknown): boolean {
  if (studentId && existing.studentId && String(existing.studentId) !== String(studentId)) return true;
  return FEE_CORE_FIELDS.some((key) => {
    if (key === "studentId") return false;
    return comparable(existing[key]) !== comparable(next[key]);
  });
}

type PlanLike = {
  _id: unknown;
  stCode?: string | null;
  normalizedStCode?: string | null;
  studentId?: unknown;
  payments?: Array<Record<string, unknown>>;
};

type ReconcileStudent = { _id?: unknown; course?: string | null };

/**
 * Keeps the paired `StudentFee.payments[]` subdocument in step with the
 * corrected FeePayment receipt. Manual plan copies override imported copies in
 * the fee summary, so updating only FeePayment would leave the stale amount
 * visible. Only the subdocument with the same MR No. is touched.
 */
async function syncPlanPayments(rows: NormalizedFee[], studentByCode: Map<string, ReconcileStudent>): Promise<number> {
  const codes = [...new Set(rows.map((row) => normalizeFeeStCode(row.stCode)).filter(Boolean))];
  if (!codes.length) return 0;
  const plans = await StudentFee.find({
    $or: [
      { stCode: { $in: codes } },
      { normalizedStCode: { $in: codes } },
      { studentId: { $in: [...studentByCode.values()].map((student) => student._id).filter(Boolean) } }
    ]
  }).lean<PlanLike[]>();

  const byCode = new Map<string, PlanLike>();
  const byStudentId = new Map<string, PlanLike>();
  for (const plan of plans) {
    const code = normalizeFeeStCode(plan.stCode || plan.normalizedStCode);
    if (code && !byCode.has(code)) byCode.set(code, plan);
    if (plan.studentId) byStudentId.set(String(plan.studentId), plan);
  }

  const operations: Array<Record<string, unknown>> = [];
  for (const row of rows) {
    const student = studentByCode.get(row.stCode);
    const plan = byCode.get(normalizeFeeStCode(row.stCode)) ?? (student?._id ? byStudentId.get(String(student._id)) : undefined);
    if (!plan) continue;
    const payments = Array.isArray(plan.payments) ? plan.payments : [];
    const targetMrNo = normalizeReceiptNo(row.normalizedMrNo || row.mrNo);
    const index = payments.findIndex((payment) => normalizeReceiptNo(payment.normalizedMrNo || payment.receiptNo) === targetMrNo);
    if (index < 0) continue;

    const items = row.items.map((item) => ({
      purpose: item.purpose,
      type: item.type,
      feeBucket: item.feeBucket,
      amount: item.amount,
      installmentMonth: item.installmentMonth
    }));
    operations.push({
      updateOne: {
        filter: { _id: plan._id },
        update: {
          $set: {
            [`payments.${index}.receiptNo`]: row.mrNo,
            [`payments.${index}.normalizedMrNo`]: row.normalizedMrNo,
            [`payments.${index}.paymentDate`]: row.paymentDate,
            [`payments.${index}.paymentMethod`]: row.paymentMode,
            [`payments.${index}.transactionId`]: row.transactionId,
            [`payments.${index}.referenceNumber`]: row.transactionId,
            [`payments.${index}.totalAmount`]: row.amountPaid,
            [`payments.${index}.registrationFee`]: row.otherFees.registrationFee,
            [`payments.${index}.labCharge`]: row.otherFees.labCharge,
            [`payments.${index}.lateFine`]: row.otherFees.lateFine,
            [`payments.${index}.items`]: items
          }
        }
      }
    });
  }
  if (operations.length) await StudentFee.bulkWrite(operations as never, { ordered: false });
  return operations.length;
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.create");
    await ensureCanonicalIndexes();
    const body = await request.json().catch(() => ({})) as { sessionId?: string; rows?: RawFeeRow[]; reconcileExisting?: boolean };
    const sessionId = String(body.sessionId ?? "");
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 3000) : [];
    // Opt-in correction of previously entered receipts (including MANUAL). The
    // default keeps the old "never overwrite manual entries" behaviour.
    const reconcileExisting = body.reconcileExisting === true;
    if (!sessionId || rows.length === 0) return NextResponse.json({ ok: false, error: "INVALID_CHUNK" }, { status: 400 });

    const session = await ImportSession.findOne({ sessionId, actorId: actor.id });
    if (!session) return NextResponse.json({ ok: false, error: "SESSION_NOT_FOUND" }, { status: 404 });
    if (session.status !== "RUNNING") return NextResponse.json({ ok: false, error: `SESSION_${session.status}` }, { status: 409 });

    const importedCodes = [...new Set((session.stCodes ?? []).map(String).filter(Boolean))];

    const deduped = dedupeFeeRows(rows);
    const normalizedRows = deduped.rows.map(normalizeFeeRow).filter((row): row is NonNullable<typeof row> => Boolean(row));
    const uniqueRows = new Map<string, (typeof normalizedRows)[number]>();
    for (const row of normalizedRows) {
      const key = feeKey(row);
      if (!uniqueRows.has(key)) uniqueRows.set(key, row);
    }
    // Fees are matched strictly by normalizedStCode against every existing
    // student in MongoDB (plus any students imported in this session), never by
    // row Course and never requiring the student phase to cover the code.
    const feeCodes = [...new Set([...uniqueRows.values()].map((row) => row.stCode).filter(Boolean))];
    const students = feeCodes.length
      ? await Student.find({
          $or: [
            { stCode: { $in: [...feeCodes, ...importedCodes] } },
            { normalizedStCode: { $in: [...feeCodes, ...importedCodes] } },
            { studentNumber: { $in: [...feeCodes, ...importedCodes] } }
          ]
        }).select("_id stCode normalizedStCode studentNumber course courseCode fullName studentName").lean()
      : [];
    const studentByCode = new Map<string, (typeof students)[number]>();
    for (const student of students) {
      const code = extractNormalizedStCode(
        student.stCode || student.normalizedStCode || student.studentNumber,
        student.fullName || student.studentName
      );
      if (code && !studentByCode.has(code)) studentByCode.set(code, student);
    }
    const unmatchedRows = [...uniqueRows.values()].filter((row) => !studentByCode.has(row.stCode));
    const matchedRows = [...uniqueRows.values()].filter((row) => studentByCode.has(row.stCode));

    const codes = [...new Set(matchedRows.map((row) => row.stCode))];
    const existingPayments = codes.length
      ? await FeePayment.find({ $or: [{ stCode: { $in: codes } }, { normalizedStCode: { $in: codes } }] }).lean()
      : [];
    const byKey = new Map<string, Record<string, unknown>>();
    for (const payment of existingPayments) {
      const record = payment as Record<string, unknown>;
      if (record.normalizedPaymentKey) byKey.set(String(record.normalizedPaymentKey), record);
      const stCode = String(record.normalizedStCode || record.stCode || "");
      const mrNo = normalizeMrNo(record.normalizedMrNo) || normalizeMrNo(record.mrNo);
      const financialYear = String(record.financialYear ?? "");
      if (stCode && mrNo) byKey.set(`${stCode}|${mrNo}|${financialYear}`, record);
    }
    const changedRows = matchedRows.filter((row) => {
      const existing = byKey.get(row.normalizedPaymentKey) ?? byKey.get(`${row.stCode}|${row.normalizedMrNo}|${row.financialYear}`);
      if (!existing) return true;
      // MANUAL receipts are left untouched unless reconciliation is requested.
      if (String(existing.source ?? "") === "MANUAL" && !reconcileExisting) return false;
      return feeChanged(existing, row.set, studentByCode.get(row.stCode)?._id ?? null);
    });

    const operations = buildFeeUpsertOperations(changedRows, {
      sessionId,
      syncBatchId: sessionId,
      fileName: session.fileName,
      studentByCode
    });
    let inserted = 0;
    let updated = 0;
    if (operations.length) {
      const result = await FeePayment.bulkWrite(operations as never, { ordered: false });
      inserted = (result.upsertedCount ?? 0) || 0;
      updated = (result.modifiedCount ?? 0) || 0;
    }
    // Mirror corrected values onto the StudentFee plan subdocument so the fee
    // summary (where plan copies win) shows the same amounts. Reconciliation
    // mode syncs every matched receipt, because a stale plan copy with a
    // different amount would otherwise be counted as a second receipt by the
    // synoptic report's amount-inclusive dedupe key.
    const reconcileTargets = reconcileExisting ? matchedRows : changedRows;
    const reconciledPlanPayments = reconcileTargets.length ? await syncPlanPayments(reconcileTargets, studentByCode) : 0;
    const unchanged = Math.max(0, matchedRows.length - inserted - updated);

    if (matchedRows.length) {
      // Payment-list-only workbooks have no student master, so their codes are
      // tracked separately and only used for reconciliation/finalize guards.
      await ImportSession.updateOne({ sessionId }, {
        $addToSet: { feeStCodes: { $each: codes } }
      });
    }

    if (unmatchedRows.length) {
      const skippedOps = unmatchedRows.map((row) => ({
        updateOne: {
          filter: { sessionId, kind: "UNMATCHED_FEE", stCode: row.stCode, rowNumber: Number(row.set.sourceRow ?? 0) },
          update: {
            $set: {
              sessionId,
              fileName: session.fileName,
              kind: "UNMATCHED_FEE",
              stCode: row.stCode,
              rowNumber: Number(row.set.sourceRow ?? 0),
              primaryName: String(row.set.studentNameClean ?? ""),
              conflictingName: String(row.set.rawStudentName ?? ""),
              details: { amountPaid: row.amountPaid, mrNo: row.mrNo }
            },
            $setOnInsert: { status: "OPEN" }
          },
          upsert: true
        }
      }));
      await ImportConflict.bulkWrite(skippedOps as never, { ordered: false });
    }

    await ImportSession.updateOne({ sessionId }, {
      $inc: {
        "counts.matchedFees": matchedRows.length,
        "counts.unmatchedFeesSkipped": unmatchedRows.length,
        "counts.duplicatesMerged": deduped.conflicts.length,
        "counts.warnings": rows.length - normalizedRows.length
      }
    });

    const unmatchedStCodes = [...new Set(unmatchedRows.map((row) => row.stCode).filter(Boolean))];

    return NextResponse.json({
      ok: true,
      reconcileExisting,
      received: rows.length,
      inserted,
      updated,
      skipped: unchanged,
      upserted: matchedRows.length,
      matchedFees: matchedRows.length,
      skippedUnmatchedFees: unmatchedRows.length,
      unmatchedStCodes,
      reconciledPlanPayments,
      orphanFees: 0,
      duplicatesMerged: deduped.conflicts.length
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "FEE_CHUNK_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
