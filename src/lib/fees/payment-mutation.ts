import mongoose from "mongoose";
import { writeDeletionBackup } from "@/lib/data-safety";
import { financialYearForIstDate, istDateKey } from "@/lib/ist-date";
import { recalculateStudentFeesForPayment } from "@/lib/import/fee-aggregate";
import { parseSafeDate } from "@/lib/import/canonical";
import { buildFeePaymentFields, normalizeFeePayment, normalizePaymentMode, type LedgerFeeItem } from "@/lib/fees/fee-ledger";
import { normalizeFeeStCode, normalizeReceiptNo } from "@/lib/fees/student-fee-summary";
import { canonicalPurpose, resolveFeeBucket } from "@/lib/student-import/course-fee-rules";
import AuditLog from "@/models/AuditLog";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";

/**
 * Fee receipts are written to two stores:
 *   - `FeePayment` (`student_fee_payments`) — the canonical ledger row, and
 *   - `StudentFee.payments[]` — the receipt copy shown by the profile.
 *
 * Whenever a receipt is edited or deleted both copies must move together,
 * otherwise a deleted receipt "ghosts" back from the other store or an edit
 * leaves the balance stale. This module is the single place that performs
 * those dual-store mutations. It never removes or rewrites records unrelated
 * to the targeted receipt.
 */

type AnyDoc = Record<string, unknown>;

export type PaymentTarget = {
  id?: unknown;
  feePaymentId?: unknown;
  planPaymentId?: unknown;
  mrNo?: unknown;
  stCode?: unknown;
};

export type PlanPaymentMatch = { plan: AnyDoc; payment: AnyDoc };

type ResolvedPayment = {
  feePayment: AnyDoc | null;
  plans: AnyDoc[];
  matches: PlanPaymentMatch[];
};

export type PaymentSummary = {
  totalFee: number;
  totalPaid: number;
  dueAmount: number;
  feeStatus: string;
};

export type PaymentUpdateResult =
  | { ok: true; payment: AnyDoc; summary: PaymentSummary | null }
  | { ok: false; status: number; error: string };

export type PaymentDeleteResult =
  | {
      ok: true;
      deleted: number;
      deletedReceipts: Array<{ mrNo: string; stCode: string; amountPaid: number }>;
      legacyReversals: number;
      summary: PaymentSummary | null;
    }
  | { ok: false; status: number; error: string };

const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const str = (value: unknown): string => String(value ?? "").trim();

const round2 = (value: number): number => Math.round(value * 100) / 100;

const isObjectId = (value: unknown): boolean =>
  Boolean(value) && mongoose.isValidObjectId(value) && /^[a-f\d]{24}$/i.test(String(value));

function firstObjectId(...values: unknown[]): string {
  for (const value of values) {
    const text = str(value);
    if (isObjectId(text)) return text;
  }
  return "";
}

function asDoc(value: unknown): AnyDoc | null {
  return value && typeof value === "object" ? (value as AnyDoc) : null;
}

function subdocId(doc: AnyDoc | null): string {
  return doc ? str(doc._id) : "";
}

function cleanReceiptNo(value: unknown): string {
  return str(value).replace(/\.0+$/, "");
}

function paymentsOf(plan: AnyDoc): AnyDoc[] {
  return Array.isArray(plan.payments) ? (plan.payments as AnyDoc[]) : [];
}

/**
 * Normalise an explicit itemised breakup into canonical purposes/buckets.
 * Only positive, finite amounts are kept.
 */
export function normalizePaymentItems(raw: unknown, fallbackMonth = ""): LedgerFeeItem[] {
  const list = Array.isArray(raw) ? raw : [];
  const items: LedgerFeeItem[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const amount = round2(num(item.amount));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const purpose = canonicalPurpose(item.purpose ?? item.type);
    items.push({
      purpose,
      type: str(item.type ?? item.purpose) || purpose,
      feeBucket: resolveFeeBucket(item.feeBucket ?? purpose),
      amount,
      installmentMonth: str(item.installmentMonth ?? fallbackMonth),
    });
  }
  return items;
}

/** Scale an existing itemised breakup proportionally to a new total. */
export function scalePaymentItems(items: LedgerFeeItem[], targetAmount: number): LedgerFeeItem[] {
  const target = round2(targetAmount);
  const oldTotal = round2(items.reduce((sum, item) => sum + item.amount, 0));
  if (!items.length || oldTotal <= 0 || target <= 0) return [];
  const scaled = items.map((item) => ({
    ...item,
    amount: round2((item.amount / oldTotal) * target),
  }));
  // Rounding can leave a few paise unallocated; park the remainder on the
  // first item so the itemised total always equals the receipt total.
  const diff = round2(target - scaled.reduce((sum, item) => sum + item.amount, 0));
  scaled[0].amount = round2(scaled[0].amount + diff);
  return scaled.filter((item) => item.amount > 0);
}

function matchSubdocument(plan: AnyDoc, feePayment: AnyDoc): AnyDoc | null {
  const payments = paymentsOf(plan);
  const mrNo = normalizeReceiptNo(feePayment.mrNo ?? feePayment.normalizedMrNo);
  if (mrNo) {
    const byMr = payments.find(
      (payment) => normalizeReceiptNo(payment.normalizedMrNo || payment.receiptNo) === mrNo,
    );
    if (byMr) return byMr;
  }
  const dateKey = feePayment.paymentDate ? istDateKey(feePayment.paymentDate) : "";
  const amount = num(feePayment.amountPaid ?? feePayment.totalAmount);
  if (dateKey) {
    const byDate = payments.find(
      (payment) =>
        istDateKey(payment.paymentDate) === dateKey &&
        Math.abs(num(payment.totalAmount) - amount) < 0.51,
    );
    if (byDate) return byDate;
  }
  return null;
}

async function findPlansForIdentity(doc: AnyDoc): Promise<AnyDoc[]> {
  const or: Record<string, unknown>[] = [];
  if (doc.studentId && mongoose.isValidObjectId(doc.studentId)) or.push({ studentId: doc.studentId });
  const stCode = str(doc.stCode);
  const normalizedStCode = str(doc.normalizedStCode) || normalizeFeeStCode(stCode);
  if (stCode) or.push({ stCode });
  if (normalizedStCode) or.push({ normalizedStCode });
  if (!or.length) return [];
  const plans = await StudentFee.find({ $or: or }).lean();
  return plans as unknown as AnyDoc[];
}

async function findPairedFeePayment(plan: AnyDoc | null, payment: AnyDoc): Promise<AnyDoc | null> {
  const stCode = normalizeFeeStCode(plan?.stCode ?? plan?.normalizedStCode);
  const mrNo = normalizeReceiptNo(payment.normalizedMrNo || payment.receiptNo);
  const rawMrNo = str(payment.receiptNo);
  const or: Record<string, unknown>[] = [];
  const validStudentId = plan?.studentId && mongoose.isValidObjectId(plan.studentId) ? plan.studentId : null;
  if (mrNo) {
    if (stCode) {
      or.push({ normalizedStCode: stCode, normalizedMrNo: mrNo });
      or.push({ stCode, normalizedMrNo: mrNo });
      if (rawMrNo) or.push({ stCode, mrNo: rawMrNo });
    }
    if (validStudentId) or.push({ studentId: validStudentId, normalizedMrNo: mrNo });
  } else if (validStudentId && payment.paymentDate) {
    const date = new Date(String(payment.paymentDate));
    if (!Number.isNaN(date.getTime())) {
      or.push({
        studentId: validStudentId,
        paymentDate: date,
        amountPaid: num(payment.totalAmount),
      });
    }
  }
  if (!or.length) return null;
  const found = await FeePayment.findOne({ $or: or }).lean();
  return asDoc(found);
}

/**
 * Resolve the receipt id shown by the ledger table. The id can belong to a
 * `FeePayment` document or to a `StudentFee.payments[]` subdocument; both
 * resolve to the same pair so edit/delete always touch both stores together.
 */
export async function resolvePaymentTarget(target: PaymentTarget): Promise<ResolvedPayment | null> {
  const feeCandidate = firstObjectId(target.id, target.feePaymentId);
  const planCandidate = firstObjectId(target.planPaymentId);
  const candidate = feeCandidate || planCandidate;
  let feePayment = candidate
    ? asDoc(await FeePayment.findById(candidate).lean())
    : null;

  let plans: AnyDoc[] = [];
  if (feePayment) {
    plans = await findPlansForIdentity(feePayment);
    if (planCandidate) {
      const extra = (await StudentFee.find({ "payments._id": planCandidate }).lean()) as unknown as AnyDoc[];
      for (const plan of extra) {
        if (!plans.some((existing) => str(existing._id) === str(plan._id))) plans.push(plan);
      }
    }
  } else if (candidate) {
    const withSubdoc = (await StudentFee.find({ "payments._id": planCandidate || candidate }).lean()) as unknown as AnyDoc[];
    if (withSubdoc.length) plans = withSubdoc;
  }

  let planPayment: AnyDoc | null = null;
  if (planCandidate || candidate) {
    const planIds = [planCandidate, candidate].filter(Boolean);
    for (const plan of plans) {
      const payment = paymentsOf(plan).find((entry) => planIds.includes(str(entry._id)));
      if (payment) {
        planPayment = payment;
        break;
      }
    }
  }

  if (!feePayment && planPayment) {
    const hostPlan = plans.find((plan) => paymentsOf(plan).some((entry) => str(entry._id) === str(planPayment?._id))) ?? plans[0] ?? null;
    feePayment = await findPairedFeePayment(hostPlan, planPayment);
  }

  // Fallback for bulk deletes that only carry stCode + MR No.
  if (!feePayment && !planPayment && str(target.mrNo)) {
    const stCode = normalizeFeeStCode(target.stCode);
    const rawMrNo = cleanReceiptNo(target.mrNo);
    const mrNo = normalizeReceiptNo(rawMrNo);
    if (stCode && mrNo) {
      feePayment = asDoc(
        await FeePayment.findOne({
          $or: [
            { normalizedStCode: stCode, normalizedMrNo: mrNo },
            { stCode, normalizedMrNo: mrNo },
            { stCode, mrNo: rawMrNo },
          ],
        }).lean(),
      );
      const plan = asDoc(
        await StudentFee.findOne({
          $or: [{ stCode }, { normalizedStCode: stCode }],
        }).lean(),
      );
      if (plan) {
        plans = [plan];
        const payment = paymentsOf(plan).find(
          (entry) => normalizeReceiptNo(entry.normalizedMrNo || entry.receiptNo) === mrNo,
        );
        if (payment) planPayment = payment;
      }
    }
  }

  if (!feePayment && !planPayment) return null;

  if (feePayment && plans.length === 0) {
    plans = await findPlansForIdentity(feePayment);
  }

  const matches: PlanPaymentMatch[] = [];
  if (feePayment) {
    for (const plan of plans) {
      const payment = matchSubdocument(plan, feePayment);
      if (payment) matches.push({ plan, payment });
    }
  }
  if (planPayment) {
    const hostPlan = plans.find((plan) =>
      paymentsOf(plan).some((entry) => str(entry._id) === str(planPayment?._id)),
    );
    if (hostPlan && !matches.some((match) => str(match.payment._id) === str(planPayment?._id))) {
      matches.push({ plan: hostPlan, payment: planPayment });
    }
  }

  return { feePayment, plans, matches };
}

function basePaymentDoc(resolved: ResolvedPayment): AnyDoc {
  if (resolved.feePayment) return resolved.feePayment;
  const match = resolved.matches[0];
  const plan = match?.plan ?? resolved.plans[0] ?? null;
  const payment = match?.payment ?? null;
  if (!payment) return {};
  return {
    _id: payment._id,
    stCode: plan?.stCode ?? "",
    normalizedStCode: plan?.normalizedStCode ?? normalizeFeeStCode(plan?.stCode),
    studentId: plan?.studentId ?? null,
    mrNo: payment.receiptNo ?? payment.normalizedMrNo ?? "",
    amountPaid: payment.totalAmount ?? 0,
    paymentDate: payment.paymentDate ?? null,
    course: plan?.course ?? "",
    items: payment.items ?? [],
    breakup: undefined,
    installmentMonth: payment.installmentMonth ?? "",
    paymentMode: payment.paymentMethod ?? "",
    referenceNumber: payment.referenceNumber ?? payment.transactionId ?? "",
    transactionId: payment.transactionId ?? payment.referenceNumber ?? "",
    note: payment.note ?? "",
    paidMonths: payment.paidMonths ?? [],
  };
}

/**
 * Build the `normalizedPaymentKey` for an edited receipt without corrupting
 * the existing convention. Imported keys are `stCode|MR|financialYear`, while
 * manual keys are `stCode|MR`; both shapes are preserved.
 */
function rebuildPaymentKey(
  existingKey: string,
  stCode: string,
  normalizedStCode: string,
  normalizedMrNo: string,
  financialYear: string,
): string {
  if (!normalizedMrNo) return "";
  const prefix = str(stCode) || str(normalizedStCode);
  const parts = existingKey.split("|");
  if (parts.length >= 3) {
    const leading = parts[0] || prefix;
    return `${leading}|${normalizedMrNo}|${financialYear}`;
  }
  return `${prefix}|${normalizedMrNo}`;
}

async function studentSummary(
  studentId: unknown,
  stCode: string,
): Promise<PaymentSummary | null> {
  let student = studentId && mongoose.isValidObjectId(studentId)
    ? asDoc(
        await Student.findById(String(studentId))
          .select("totalFee fee totalFeesPaid totalPaid dueAmount feeStatus")
          .lean(),
      )
    : null;
  if (!student && stCode) {
    student = asDoc(
      await Student.findOne({
        $or: [
          { stCode },
          { normalizedStCode: stCode },
          { studentNumber: stCode },
        ],
      })
        .select("totalFee fee totalFeesPaid totalPaid dueAmount feeStatus")
        .lean(),
    );
  }
  if (!student) return null;
  return {
    totalFee: num(student.totalFee) || num(student.fee),
    totalPaid: num(student.totalFeesPaid) || num(student.totalPaid),
    dueAmount: num(student.dueAmount),
    feeStatus: str(student.feeStatus),
  };
}

function normalizePaidMonths(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((month) => str(month)).filter((month) => /^\d{4}-\d{2}$/.test(month)))];
}

/**
 * Edit one receipt in both stores. Only the targeted payment is written; the
 * student's plan totals (`courseFeeTotal`, `discount`, `admissionFee`,
 * `registrationFee`, `idCardFee`) are never touched here.
 */
export async function updatePaymentReceipt(input: {
  id: string;
  body: Record<string, unknown>;
}): Promise<PaymentUpdateResult> {
  if (!isObjectId(input.id)) {
    return { ok: false, status: 400, error: "Invalid payment id." };
  }
  const body = input.body ?? {};
  const resolved = await resolvePaymentTarget({ id: input.id });
  if (!resolved || (!resolved.feePayment && resolved.matches.length === 0)) {
    return { ok: false, status: 404, error: "Payment record not found." };
  }

  const base = basePaymentDoc(resolved);
  const baseMrNo = cleanReceiptNo(base.mrNo);
  const stCode = str(base.stCode);
  const normalizedStCode = normalizeFeeStCode(base.normalizedStCode || stCode);
  const studentId = base.studentId ?? null;

  const mrNoProvided = body.mrNo !== undefined || body.receiptNo !== undefined;
  const nextMrNo = mrNoProvided ? cleanReceiptNo(body.mrNo ?? body.receiptNo) : baseMrNo;
  if (!nextMrNo) {
    return { ok: false, status: 400, error: "MR number is required for a fee receipt." };
  }
  const normalizedMrNo = normalizeReceiptNo(nextMrNo);

  let nextDate: Date;
  if (body.paymentDate !== undefined) {
    const parsed = parseSafeDate(body.paymentDate);
    if (!parsed.date) return { ok: false, status: 400, error: "Invalid payment date." };
    nextDate = parsed.date;
  } else {
    const parsed = base.paymentDate ? new Date(String(base.paymentDate)) : null;
    if (!parsed || Number.isNaN(parsed.getTime())) {
      return { ok: false, status: 400, error: "Invalid payment date." };
    }
    nextDate = parsed;
  }

  const monthProvided = body.installmentMonth !== undefined;
  const nextMonth = monthProvided ? str(body.installmentMonth) : str(base.installmentMonth);
  const modeProvided = body.paymentMode !== undefined || body.paymentMethod !== undefined;
  const refProvided =
    body.referenceNumber !== undefined ||
    body.transactionId !== undefined ||
    body.utr !== undefined;
  const paidMonthsProvided = body.paidMonths !== undefined;

  const amountProvided =
    body.amountPaid !== undefined ||
    body.amount !== undefined ||
    body.amtPaid !== undefined ||
    body.totalAmount !== undefined;
  const itemsProvided = Array.isArray(body.items) && body.items.length > 0;
  const headsProvided =
    body.admissionFee !== undefined ||
    body.installmentFee !== undefined ||
    body.otherFees !== undefined;

  let structured = false;
  let items: LedgerFeeItem[] = [];
  let fields: ReturnType<typeof buildFeePaymentFields> | null = null;

  if (itemsProvided) {
    items = normalizePaymentItems(body.items, nextMonth);
    if (!items.length) {
      return { ok: false, status: 400, error: "Add at least one fee item with a positive amount." };
    }
    structured = true;
  } else if (headsProvided) {
    // Section-by-section edit: rebuild canonical items from explicit heads.
    // Preserve any legacy/non-standard "other" heads already stored on the
    // receipt (e.g. PROSPECTUS/ROYALTY/MCA/DROP-OUT BACK/CERTIFICATE/custom)
    // when the caller does not explicitly provide them, so editing one head
    // never silently wipes unrelated historical accounting data.
    const existing = normalizeFeePayment(base, { legacyFallback: "other" });
    const otherInput = (body.otherFees && typeof body.otherFees === "object" && !Array.isArray(body.otherFees))
      ? { ...(body.otherFees as Record<string, unknown>) }
      : {};
    if (otherInput.legacyOther === undefined && existing.otherFees.legacyOther > 0) {
      // Keep legacyOther unless caller sent an explicit replacement.
      otherInput.legacyOther = existing.otherFees.legacyOther;
    }
    // Also preserve custom item rows whose purpose maps to "Other" bucket but is
    // not one of the 7 standard heads (legacy imported labels).
    const preservedLegacyItems = (existing.items || []).filter((item) => {
      const p = String(item.purpose || "").toUpperCase();
      const standard = new Set(["ADMISSION FEE","INSTALLMENT","COURSE FEE","TUITION FEE","REGISTRATION FEE","LAB CHARGE","LATE FINE","ID CARD FEE","EXAM FEE","KITS","CERTIFICATE CORRECTION","OTHER"]);
      return !standard.has(p) && item.amount > 0;
    }).map((item) => ({ ...item, installmentMonth: item.installmentMonth || nextMonth }));

    fields = buildFeePaymentFields({
      admissionFee: body.admissionFee !== undefined ? body.admissionFee : existing.admissionFee,
      installmentFee: body.installmentFee !== undefined ? body.installmentFee : existing.installmentFee,
      otherFees: otherInput,
      paymentDate: nextDate,
      paymentDateKey: istDateKey(nextDate),
      paymentMode: modeProvided ? body.paymentMode ?? body.paymentMethod : base.paymentMode,
      installmentMonth: nextMonth,
      legacyFallback: "other",
    });
    // Merge preserved legacy custom items (non-standard labels) if any and not
    // already represented by legacyOther amount.
    if (preservedLegacyItems.length > 0) {
      const hasLegacyOtherAmount = Number(fields.otherFees.legacyOther || 0) > 0;
      const legacyAlreadyInItems = fields.items.some((it) => String(it.purpose).toUpperCase() === "OTHER" && it.amount > 0);
      if (hasLegacyOtherAmount && !legacyAlreadyInItems) {
        // keep as-is; buildFeePaymentFields already emitted an Other item.
      } else if (!hasLegacyOtherAmount) {
        // no legacyOther amount but we had custom items - re-add them
        for (const li of preservedLegacyItems) {
          fields.items.push(li as LedgerFeeItem);
          fields.otherFees.legacyOther = round2(Number(fields.otherFees.legacyOther || 0) + Number(li.amount || 0));
          fields.otherFeesTotal = round2(Number(fields.otherFeesTotal || 0) + Number(li.amount || 0));
        }
      }
    }
    const total = round2(fields.mainFeeTotal + fields.otherFeesTotal);
    if (total <= 0) {
      return { ok: false, status: 400, error: "Total receipt amount must be greater than zero." };
    }
    // Rebuild with final total so amountPaid/amtPaid/totalAmount are consistent.
    fields = buildFeePaymentFields({
      admissionFee: fields.admissionFee,
      installmentFee: fields.installmentFee,
      otherFees: fields.otherFees,
      amountPaid: total,
      items: fields.items,
      paymentDate: nextDate,
      paymentDateKey: istDateKey(nextDate),
      paymentMode: modeProvided ? body.paymentMode ?? body.paymentMethod : base.paymentMode,
      installmentMonth: nextMonth,
      legacyFallback: "other",
    });
    items = fields.items;
    structured = true;
  } else if (amountProvided) {
    const requested = round2(
      num(body.amountPaid ?? body.amount ?? body.amtPaid ?? body.totalAmount),
    );
    if (!Number.isFinite(requested) || requested <= 0) {
      return { ok: false, status: 400, error: "Amount must be greater than zero." };
    }
    const existing = normalizePaymentItems(base.items, nextMonth);
    const fallback = existing.length
      ? existing
      : normalizeFeePayment(base, { legacyFallback: "installment" }).items;
    if (fallback.length >= 1) {
      items = scalePaymentItems(fallback, requested);
    } else {
      const purpose = base.feeBucket === "INSTITUTE_EXTRA" ? "Other" : "Installment";
      items = [
        {
          purpose,
          type: purpose,
          feeBucket: resolveFeeBucket(purpose),
          amount: requested,
          installmentMonth: nextMonth,
        },
      ];
    }
    if (!items.length) {
      return { ok: false, status: 400, error: "Amount must be greater than zero." };
    }
    structured = true;
  }

  if (structured && !fields) {
    const total = round2(items.reduce((sum, item) => sum + item.amount, 0));
    fields = buildFeePaymentFields({
      amountPaid: total,
      items,
      paymentDate: nextDate,
      paymentDateKey: istDateKey(nextDate),
      paymentMode: modeProvided ? body.paymentMode ?? body.paymentMethod : base.paymentMode,
      installmentMonth: nextMonth,
      legacyFallback: "installment",
    });
  }

  const existingKey = str((resolved.feePayment ?? base).normalizedPaymentKey);
  const nextFinancialYear = financialYearForIstDate(nextDate);
  const existingKeyParts = existingKey.split("|");
  const existingKeyHasFinancialYear = existingKeyParts.length >= 3;
  const financialYearChanged =
    existingKeyHasFinancialYear &&
    existingKeyParts[existingKeyParts.length - 1] !== nextFinancialYear;
  const mrChanged = normalizedMrNo !== normalizeReceiptNo(baseMrNo);
  const dateChanged = istDateKey(nextDate) !== istDateKey(base.paymentDate);
  // Preserve the stored key (and its `stCode|MR|FY` shape) unless the MR or the
  // financial year actually changes; rebuilding an unchanged key could break
  // import identity and duplicate detection.
  const nextKey =
    mrChanged || (dateChanged && financialYearChanged)
      ? rebuildPaymentKey(existingKey, stCode, normalizedStCode, normalizedMrNo, nextFinancialYear)
      : existingKey;

  // Only check for duplicate MR numbers when the receipt's MR actually changes.
  // This avoids false 409s for legacy rows while still giving a clear message
  // instead of an unhandled E11000 unique-index error.
  if (mrChanged) {
    const duplicateOr: Record<string, unknown>[] = [
      { normalizedStCode, normalizedMrNo },
      ...(stCode ? [{ stCode, normalizedMrNo }] : []),
      ...(nextKey ? [{ normalizedPaymentKey: nextKey }] : []),
    ];
    const duplicate = await FeePayment.findOne({
      _id: { $ne: resolved.feePayment?._id ?? new mongoose.Types.ObjectId() },
      $or: duplicateOr,
    })
      .select("_id")
      .lean();
    if (duplicate) {
      return {
        ok: false,
        status: 409,
        error: `Another payment already uses MR No. ${nextMrNo} for this student in the same financial year.`,
      };
    }

    const hostPlanId = resolved.matches[0]?.plan?._id;
    if (hostPlanId) {
      const duplicateId = subdocId(resolved.matches[0]?.payment ?? null);
      const planDuplicate = await StudentFee.findOne({
        _id: hostPlanId,
        payments: {
          $elemMatch: {
            normalizedMrNo,
            ...(duplicateId ? { _id: { $ne: new mongoose.Types.ObjectId(duplicateId) } } : {}),
          },
        },
      })
        .select("_id")
        .lean();
      if (planDuplicate) {
        return {
          ok: false,
          status: 409,
          error: `Another payment already uses MR No. ${nextMrNo} for this student in the same financial year.`,
        };
      }
    }
  }

  const set: Record<string, unknown> = {
    mrNo: nextMrNo,
    normalizedMrNo,
    normalizedPaymentKey: nextKey,
    paymentDate: nextDate,
    paymentDateKey: istDateKey(nextDate),
    financialYear: nextFinancialYear,
  };
  if (body.course !== undefined) set.course = str(body.course);
  if (modeProvided) set.paymentMode = normalizePaymentMode(body.paymentMode ?? body.paymentMethod);
  if (refProvided) {
    const reference = str(body.referenceNumber ?? body.transactionId ?? body.utr);
    set.referenceNumber = reference;
    set.transactionId = reference;
  }
  if (body.note !== undefined) set.note = str(body.note);
  if (monthProvided) set.installmentMonth = nextMonth;
  if (paidMonthsProvided) set.paidMonths = normalizePaidMonths(body.paidMonths);

  if (fields) {
    const total = fields.amountPaid;
    set.amountPaid = total;
    set.amtPaid = total;
    set.totalAmount = total;
    set.items = items;
    set.breakup = fields.breakup;
    set.feeBucket = fields.feeBucket;
    set.admissionFee = fields.admissionFee;
    set.installmentFee = fields.installmentFee;
    set.mainFeeTotal = fields.mainFeeTotal;
    set.otherFees = fields.otherFees;
    set.otherFeesTotal = fields.otherFeesTotal;
    set.lateFinePaid = fields.lateFinePaid;
    set.registrationFee = fields.otherFees.registrationFee;
    set.paymentDateKey = fields.paymentDateKey;
    set.financialYear = fields.financialYear;
  }

  let mirror = resolved.feePayment;
  let payment: AnyDoc | null = null;

  if (mirror) {
    if (!str(set.normalizedPaymentKey)) {
      const mirrorKey = str(mirror.normalizedPaymentKey);
      if (mirrorKey) set.normalizedPaymentKey = mirrorKey;
    }
    const updated = await FeePayment.findByIdAndUpdate(
      mirror._id,
      { $set: set },
      { new: true, runValidators: true },
    ).lean();
    if (!updated) return { ok: false, status: 404, error: "Payment record not found." };
    payment = asDoc(updated);
  } else {
    // The receipt may exist only on the plan. If a mirrored FeePayment already
    // exists under this MR, update it instead of creating a duplicate.
    if (normalizedMrNo) {
      const existingOr: Record<string, unknown>[] = [
        { normalizedStCode, normalizedMrNo },
        ...(stCode ? [{ stCode, normalizedMrNo }] : []),
        ...(nextKey ? [{ normalizedPaymentKey: nextKey }] : []),
      ];
      mirror = asDoc(await FeePayment.findOne({ $or: existingOr }).lean());
    }
    if (mirror) {
      if (!str(set.normalizedPaymentKey)) {
        const mirrorKey = str(mirror.normalizedPaymentKey);
        if (mirrorKey) set.normalizedPaymentKey = mirrorKey;
      }
      const updated = await FeePayment.findByIdAndUpdate(
        mirror._id,
        { $set: set },
        { new: true, runValidators: true },
      ).lean();
      if (!updated) return { ok: false, status: 404, error: "Payment record not found." };
      payment = asDoc(updated);
    } else {
      if (!str(set.normalizedPaymentKey) && normalizedMrNo) {
        set.normalizedPaymentKey = rebuildPaymentKey(
          existingKey,
          stCode,
          normalizedStCode,
          normalizedMrNo,
          nextFinancialYear,
        );
      }
      const createSet: Record<string, unknown> = {
        stCode,
        normalizedStCode,
        studentId,
        studentNameClean: str(base.studentNameClean),
        rawStudentName: str(base.rawStudentName),
        course: str(base.course),
        amountPaid: num(base.amountPaid ?? base.totalAmount),
        paymentDate: nextDate,
        paymentDateKey: istDateKey(nextDate),
        financialYear: financialYearForIstDate(nextDate),
        isMappedToStudent: Boolean(studentId),
        source: str(base.source) || "MANUAL",
        feeBucket: base.feeBucket ?? "COURSE_FEE",
        items: Array.isArray(base.items) ? base.items : [],
        installmentMonth: str(base.installmentMonth),
        paymentMode: str(base.paymentMode ?? base.paymentMethod),
        referenceNumber: str(base.referenceNumber ?? base.transactionId),
        transactionId: str(base.transactionId ?? base.referenceNumber),
        note: str(base.note),
        paidMonths: Array.isArray(base.paidMonths) ? base.paidMonths : [],
        // Explicit edits win over the defaults above.
        ...set,
      };
      const created = await FeePayment.create(createSet);
      payment = asDoc(created.toObject());
    }
  }

  // Mirror the edit onto the plan copy. Positional `$` updates touch only the
  // matched subdocument — never the plan's fee totals or any other receipt.
  for (const match of resolved.matches) {
    const planId = match.plan._id;
    const paymentId = match.payment._id;
    if (!planId || !paymentId) continue;
    const planSet: Record<string, unknown> = {
      "payments.$.receiptNo": nextMrNo,
      "payments.$.normalizedMrNo": normalizedMrNo,
      "payments.$.paymentDate": nextDate,
    };
    if (modeProvided) planSet["payments.$.paymentMethod"] = normalizePaymentMode(body.paymentMode ?? body.paymentMethod);
    if (refProvided) {
      const reference = str(body.referenceNumber ?? body.transactionId ?? body.utr);
      planSet["payments.$.referenceNumber"] = reference;
      planSet["payments.$.transactionId"] = reference;
    }
    if (body.note !== undefined) planSet["payments.$.note"] = str(body.note);
    if (monthProvided) planSet["payments.$.installmentMonth"] = nextMonth;
    if (paidMonthsProvided) planSet["payments.$.paidMonths"] = normalizePaidMonths(body.paidMonths);
    if (fields) {
      planSet["payments.$.totalAmount"] = fields.amountPaid;
      planSet["payments.$.items"] = items;
      planSet["payments.$.registrationFee"] = fields.otherFees.registrationFee;
      planSet["payments.$.labCharge"] = fields.otherFees.labCharge;
      planSet["payments.$.lateFine"] = fields.otherFees.lateFine;
    }
    await StudentFee.updateOne(
      { _id: planId, "payments._id": paymentId },
      { $set: planSet },
    );
  }

  await recalculateStudentFeesForPayment({
    studentId,
    stCode,
    normalizedStCode,
  });

  const summary = await studentSummary(studentId, stCode || normalizedStCode);
  const auditPrevious = resolved.feePayment ?? base;
  const auditNew = payment ?? { ...base, ...set };
  try {
    await AuditLog.create({
      actorId: null,
      action: "FEE_RECEIPT_UPDATED",
      entityType: "FeePayment",
      entityId: str((payment ?? base)._id),
      summary: `Updated fee receipt ${nextMrNo} (${stCode || normalizedStCode})`,
      previousValues: auditPrevious,
      newValues: auditNew,
    });
  } catch (auditError) {
    console.error("[fees:update:audit]", {
      stage: "audit",
      message: auditError instanceof Error ? auditError.message : "AUDIT_FAILED",
    });
  }

  return { ok: true, payment: payment ?? { ...base, ...set }, summary };
}

async function reverseLegacyLedgerEntries(input: {
  studentId: unknown;
  mrNo: string;
  normalizedMrNo: string;
  actorId: string;
}): Promise<number> {
  const studentId = input.studentId;
  if (!studentId || !mongoose.isValidObjectId(studentId)) return 0;
  const receiptNumbers = [...new Set([input.mrNo, input.normalizedMrNo].filter(Boolean))];
  if (!receiptNumbers.length) return 0;

  const entries = (await FeeLedgerEntry.find({
    studentId,
    receiptNumber: { $in: receiptNumbers },
    kind: "PAYMENT",
  }).lean()) as unknown as AnyDoc[];

  let reversed = 0;
  for (const entry of entries) {
    if (!entry._id) continue;
    const alreadyReversed = await FeeLedgerEntry.exists({
      reversesEntryId: entry._id,
      kind: "REVERSAL",
    });
    if (alreadyReversed) continue;
    const amountPaise = Math.max(0, Math.round(num(entry.amountPaise)));
    if (amountPaise < 1) continue;
    try {
      await FeeLedgerEntry.create({
        studentId: entry.studentId,
        enrollmentId: entry.enrollmentId ?? undefined,
        studentIdentifier: entry.studentIdentifier ?? undefined,
        kind: "REVERSAL",
        amountPaise,
        paidAt: new Date(),
        receiptNumber: str(entry.receiptNumber) || input.mrNo || input.normalizedMrNo,
        paymentMethod: entry.paymentMethod ?? "UNKNOWN",
        referenceNumber: entry.referenceNumber ?? undefined,
        note: `Reversed because receipt ${input.mrNo || input.normalizedMrNo} was deleted.`,
        source: "MANUAL",
        reversesEntryId: entry._id,
        createdBy: input.actorId,
      });
      reversed += 1;
    } catch (error) {
      console.error("[fees:delete:ledger-reversal]", {
        stage: "reversal",
        message: error instanceof Error ? error.message : "REVERSAL_FAILED",
      });
    }
  }
  return reversed;
}

/**
 * Delete one or more receipts from both stores. Every targeted document is
 * snapshotted to `backups/` (and the audit log) before anything is removed.
 * Deleting a receipt never touches another receipt or another student.
 */
export async function deletePaymentReceipts(input: {
  targets: PaymentTarget[];
  actor: { id: string; name?: string; role?: string };
}): Promise<PaymentDeleteResult> {
  const targets = Array.isArray(input.targets) ? input.targets : [];
  if (!targets.length) {
    return { ok: false, status: 400, error: "No receipts selected." };
  }

  const resolvedList: ResolvedPayment[] = [];
  const seen = new Set<string>();
  for (const target of targets) {
    const resolved = await resolvePaymentTarget(target);
    if (!resolved) continue;
    const identity =
      str(resolved.feePayment?._id) ||
      str(resolved.matches[0]?.payment?._id) ||
      `${str(target.stCode)}|${normalizeReceiptNo(target.mrNo)}`;
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    resolvedList.push(resolved);
  }
  if (!resolvedList.length) {
    return { ok: false, status: 404, error: "Payment record not found." };
  }

  const feeDocs = resolvedList
    .map((resolved) => resolved.feePayment)
    .filter((doc): doc is AnyDoc => Boolean(doc));
  const planDocs = [
    ...new Map(
      resolvedList
        .flatMap((resolved) => resolved.matches.map((match) => match.plan))
        .filter((plan) => Boolean(plan?._id))
        .map((plan) => [str(plan._id), plan] as const),
    ).values(),
  ];
  const legacyEntries: AnyDoc[] = [];
  for (const resolved of resolvedList) {
    const identity = resolved.feePayment ?? resolved.matches[0]?.plan ?? {};
    if (!identity.studentId || !mongoose.isValidObjectId(identity.studentId)) continue;
    const receiptNumbers = [
      ...new Set(
        [
          str(resolved.feePayment?.mrNo),
          normalizeReceiptNo(resolved.feePayment?.mrNo),
          str(resolved.matches[0]?.payment?.receiptNo),
          normalizeReceiptNo(resolved.matches[0]?.payment?.receiptNo),
        ].filter(Boolean),
      ),
    ];
    if (!receiptNumbers.length) continue;
    const entries = (await FeeLedgerEntry.find({
      studentId: identity.studentId,
      receiptNumber: { $in: receiptNumbers },
    }).lean()) as unknown as AnyDoc[];
    for (const entry of entries) {
      if (!legacyEntries.some((existing) => str(existing._id) === str(entry._id))) {
        legacyEntries.push(entry);
      }
    }
  }

  await writeDeletionBackup({
    area: "fee-receipt",
    requestedBy: input.actor.id,
    filters: {
      targetIds: targets.map((target) => firstObjectId(target.id, target.feePaymentId, target.planPaymentId)),
      mrNos: targets.map((target) => str(target.mrNo)),
      stCodes: [...new Set(targets.map((target) => str(target.stCode)).filter(Boolean))],
    },
    documents: {
      feePayments: feeDocs,
      studentFeePlans: planDocs,
      legacyLedgerEntries: legacyEntries,
    },
  });

  try {
    await AuditLog.create({
      actorId: input.actor.id,
      actorName: input.actor.name ?? "",
      actorRole: input.actor.role ?? "",
      action: "FEE_RECEIPT_DELETED",
      entityType: "FeePayment",
      entityId: feeDocs.map((doc) => str(doc._id)).join(","),
      summary: `Deleted ${resolvedList.length} fee receipt(s)`,
      previousValues: {
        feePayments: feeDocs,
        studentFeePlans: planDocs,
        legacyLedgerEntries: legacyEntries,
        deletedAt: new Date().toISOString(),
      },
      newValues: null,
    });
  } catch (auditError) {
    console.error("[fees:delete:audit]", {
      stage: "audit",
      message: auditError instanceof Error ? auditError.message : "AUDIT_FAILED",
    });
  }

  const deletedReceipts: Array<{ mrNo: string; stCode: string; amountPaid: number }> = [];
  let deleted = 0;
  let legacyReversals = 0;

  for (const resolved of resolvedList) {
    const feePayment = resolved.feePayment;
    const mrNo = cleanReceiptNo(feePayment?.mrNo ?? resolved.matches[0]?.payment?.receiptNo);
    const normalizedMrNo = normalizeReceiptNo(mrNo);
    const stCode = str(feePayment?.stCode ?? resolved.matches[0]?.plan?.stCode);
    const amountPaid = num(feePayment?.amountPaid ?? resolved.matches[0]?.payment?.totalAmount);

    if (feePayment?._id) {
      await FeePayment.findByIdAndDelete(feePayment._id);
      deleted += 1;
    }

    // Pull only the exact matched subdocument(s). Matching by MR alone across
    // every plan could remove a different receipt that happens to share the
    // number, so the precise subdocument id is the only safe selector.
    for (const match of resolved.matches) {
      if (!match.plan._id || !match.payment._id) continue;
      await StudentFee.updateOne(
        { _id: match.plan._id },
        { $pull: { payments: { _id: match.payment._id } } },
      );
    }

    legacyReversals += await reverseLegacyLedgerEntries({
      studentId: feePayment?.studentId ?? resolved.matches[0]?.plan?.studentId,
      mrNo,
      normalizedMrNo,
      actorId: input.actor.id,
    });

    if (mrNo || amountPaid) {
      deletedReceipts.push({ mrNo, stCode, amountPaid });
    }
  }

  // Recalculate once per affected student.
  const recalculated = new Set<string>();
  for (const resolved of resolvedList) {
    const identity = resolved.feePayment ?? resolved.matches[0]?.plan ?? {};
    const studentId = identity.studentId ?? null;
    const stCode = str(identity.stCode);
    const normalizedStCode = str(identity.normalizedStCode) || normalizeFeeStCode(stCode);
    const key = str(studentId) || normalizedStCode || stCode;
    if (!key || recalculated.has(key)) continue;
    recalculated.add(key);
    await recalculateStudentFeesForPayment({ studentId, stCode, normalizedStCode });
  }

  const first = resolvedList[0];
  const firstIdentity = first.feePayment ?? first.matches[0]?.plan ?? {};
  const summary = await studentSummary(
    firstIdentity.studentId ?? null,
    str(firstIdentity.stCode) || str(firstIdentity.normalizedStCode),
  );

  return { ok: true, deleted, deletedReceipts, legacyReversals, summary };
}
