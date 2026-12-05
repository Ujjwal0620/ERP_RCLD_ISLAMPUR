import { istDateKey } from "@/lib/ist-date";
import {
  OTHER_FEE_HEADS,
  emptyOtherFees,
  normalizeFeePayment,
  sumOtherFees,
  type FeePaymentLike,
  type OtherFeeKey,
  type OtherFees,
} from "@/lib/fees/fee-ledger";
import {
  resolveCourseFee,
  type FeeBucket,
  type FeePurpose,
} from "@/lib/student-import/course-fee-rules";

export type FeeItemInput = {
  purpose?: unknown;
  type?: unknown;
  feeBucket?: unknown;
  amount?: unknown;
  installmentMonth?: unknown;
};

export type PaymentRecordInput = {
  id?: unknown;
  _id?: unknown;
  stCode?: unknown;
  normalizedStCode?: unknown;
  mrNo?: unknown;
  receiptNo?: unknown;
  normalizedMrNo?: unknown;
  paymentDate?: unknown;
  paymentDateKey?: unknown;
  paidAt?: unknown;
  amountPaid?: unknown;
  amount?: unknown;
  amtPaid?: unknown;
  totalAmount?: unknown;
  admissionFee?: unknown;
  installmentFee?: unknown;
  mainFeeTotal?: unknown;
  otherFees?: unknown;
  otherFeesTotal?: unknown;
  lateFinePaid?: unknown;
  course?: unknown;
  source?: unknown;
  items?: FeeItemInput[];
  breakup?: Record<string, unknown> | null;
  installmentMonth?: unknown;
  paymentMode?: unknown;
  paymentMethod?: unknown;
  referenceNumber?: unknown;
  note?: unknown;
};

export type NormalizedFeeItem = {
  purpose: FeePurpose;
  type: string;
  feeBucket: FeeBucket;
  amount: number;
  installmentMonth: string;
};

export type UnifiedReceipt = {
  id: string;
  stCode: string;
  mrNo: string;
  normalizedMrNo: string;
  paymentDate: string | null;
  amount: number;
  course: string;
  source: "MANUAL" | "IMPORT";
  items: NormalizedFeeItem[];
  admissionFeePaid: number;
  installmentFeePaid: number;
  mainFeePaid: number;
  otherFees: OtherFees;
  otherFeesTotal: number;
  lateFinePaid: number;
  courseFeePaid: number;
  instituteExtraPaid: number;
  bucket: FeeBucket | "MIXED";
  installmentMonth: string;
  paymentMode: string;
  referenceNumber: string;
  note: string;
  duplicateCount: number;
  /** Mongo id of the mirrored receipt in the FeePayment collection, when present. */
  feePaymentId?: string;
  /** Mongo subdocument id of the receipt stored on the StudentFee plan. */
  planPaymentId?: string;
};

export type StudentFeeSummary = {
  courseFeeTotal: number;
  discount: number;
  payable: number;
  coursePaid: number;
  due: number;
  feeStatus: "Paid" | "Partial" | "Not Paid";
  admissionFeePaid: number;
  installmentFeePaid: number;
  mainFeePaid: number;
  otherFees: OtherFees;
  otherFeesTotal: number;
  otherFeesDue: number;
  registrationCharges: number;
  idCardCharges: number;
  lateFine: number;
  lateFinePaid: number;
  labCharges: number;
  examCharges: number;
  kitsCharges: number;
  certificateCorrectionCharges: number;
  otherCharges: number;
  totalInstituteExtras: number;
  totalCollected: number;
  admissionFee: number;
  totalFeeWithoutDiscount: number;
  receipts: UnifiedReceipt[];
  duplicateReceiptCount: number;
  plan: {
    courseFeeTotal: number;
    discount: number;
    admissionFee: number;
    registrationFee: number;
    idCardFee: number;
  } | null;
  installments: Array<{
    index: number;
    label: string;
    amount: number;
    paid: number;
    balance: number;
    status: string;
    dueDate: string | null;
  }>;
};

export function normalizeReceiptNo(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/\.0+$/, "")
    .replace(/\s+/g, "")
    .toUpperCase();
}

export function normalizeFeeStCode(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/\.0+$/, "")
    .replace(/\s+/g, "")
    .toUpperCase();
}

export function receiptDedupKey(
  record: PaymentRecordInput,
  fallbackStCode?: unknown,
): string {
  const stCode = normalizeFeeStCode(
    record.normalizedStCode || record.stCode || fallbackStCode,
  );
  const mrNo =
    normalizeReceiptNo(record.normalizedMrNo) ||
    normalizeReceiptNo(record.mrNo) ||
    normalizeReceiptNo(record.receiptNo);
  if (mrNo) return `${stCode}|${mrNo}`;
  const date = istDateKey(record.paymentDate);
  return `${stCode}|${date}|${Math.round(Number(record.amountPaid ?? record.amount ?? 0) * 100)}`;
}

const number = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

function toReceipt(
  record: PaymentRecordInput,
  isImport: boolean,
  fallbackStCode?: unknown,
): UnifiedReceipt {
  const ledger = normalizeFeePayment(record as FeePaymentLike, {
    legacyFallback: isImport ? "installment" : "other",
  });
  const items = ledger.items;
  const admissionFeePaid = items
    .filter((item) => item.purpose === "Admission Fee")
    .reduce((sum, item) => sum + item.amount, 0);
  const installmentFeePaid = items
    .filter((item) => item.purpose === "Installment")
    .reduce((sum, item) => sum + item.amount, 0);
  const courseFeePaid = ledger.mainFeeTotal;
  const instituteExtraPaid = ledger.otherFeesTotal;
  const bucket: FeeBucket | "MIXED" =
    courseFeePaid > 0 && instituteExtraPaid > 0
      ? "MIXED"
      : courseFeePaid > 0
        ? "COURSE_FEE"
        : "INSTITUTE_EXTRA";
  const rawDate = record.paymentDate ?? record.paidAt;
  const paymentDate = rawDate ? new Date(String(rawDate)) : null;
  const mrNo = String(record.mrNo ?? record.receiptNo ?? "").trim();
  return {
    id: String(record.id ?? record._id ?? receiptDedupKey(record, fallbackStCode)),
    stCode: normalizeFeeStCode(
      record.normalizedStCode || record.stCode || fallbackStCode,
    ),
    mrNo,
    normalizedMrNo: normalizeReceiptNo(record.normalizedMrNo) || normalizeReceiptNo(mrNo),
    paymentDate:
      paymentDate && !Number.isNaN(paymentDate.getTime()) ? paymentDate.toISOString() : null,
    amount: ledger.amountPaid || courseFeePaid + instituteExtraPaid,
    course: String(record.course ?? ""),
    source: isImport ? "IMPORT" : "MANUAL",
    items,
    admissionFeePaid,
    installmentFeePaid,
    mainFeePaid: courseFeePaid,
    otherFees: ledger.otherFees,
    otherFeesTotal: instituteExtraPaid,
    lateFinePaid: ledger.lateFinePaid,
    courseFeePaid,
    instituteExtraPaid,
    bucket,
    installmentMonth: String(record.installmentMonth ?? ""),
    paymentMode: ledger.paymentModeRaw || ledger.paymentMode,
    referenceNumber: String(record.referenceNumber ?? ""),
    note: String(record.note ?? ""),
    duplicateCount: 1,
    feePaymentId: isImport
      ? String(record.id ?? record._id ?? "")
      : "",
    planPaymentId: isImport
      ? ""
      : String(record.id ?? record._id ?? ""),
  };
}

export type BuildSummaryInput = {
  student?: {
    course?: unknown;
    totalFee?: unknown;
    totalFeePaid?: unknown;
    dueAmount?: unknown;
  } | null;
  plan?: {
    courseFeeTotal?: unknown;
    discount?: unknown;
    admissionFee?: unknown;
    registrationFee?: unknown;
    idCardFee?: unknown;
  } | null;
  importedPayments?: PaymentRecordInput[];
  manualPayments?: PaymentRecordInput[];
  masterTotal?: number | null;
  /** Registration code used to dedupe plan receipts, which carry no stCode. */
  stCode?: unknown;
};

/**
 * Merge manual + imported receipts, deduplicating strictly by normalized
 * St_Code + MR No. Manual records win when both exist (they carry itemised
 * breakdowns), while the duplicate import row is counted but never summed.
 */
export function buildStudentFeeSummary(input: BuildSummaryInput): StudentFeeSummary {
  const plan = input.plan
    ? {
        courseFeeTotal: number(input.plan.courseFeeTotal),
        discount: number(input.plan.discount),
        admissionFee: number(input.plan.admissionFee),
        registrationFee: number(input.plan.registrationFee),
        idCardFee: number(input.plan.idCardFee),
      }
    : null;

  const rule = resolveCourseFee(input.student?.course, input.masterTotal ?? null);
  const courseFeeTotal =
    (plan?.courseFeeTotal && plan.courseFeeTotal > 0 ? plan.courseFeeTotal : 0) ||
    number(input.student?.totalFee) ||
    (input.student?.totalFeePaid ? Number(input.student.totalFeePaid) + number(input.student.dueAmount) : 0) ||
    rule.totalFee ||
    0;
  const discount = Math.max(0, plan?.discount ?? 0);

  const merged = new Map<string, UnifiedReceipt>();
  let duplicateReceiptCount = 0;

  for (const record of input.importedPayments ?? []) {
    const receipt = toReceipt(record, true, input.stCode);
    const key = receiptDedupKey(record, input.stCode);
    const existing = merged.get(key);
    if (existing) {
      existing.duplicateCount += 1;
      duplicateReceiptCount += 1;
    } else {
      merged.set(key, receipt);
    }
  }

  for (const record of input.manualPayments ?? []) {
    const receipt = toReceipt(record, false, input.stCode);
    const key = receiptDedupKey(record, input.stCode);
    const existing = merged.get(key);
    if (existing) {
      existing.duplicateCount += 1;
      duplicateReceiptCount += 1;
      // The mirrored FeePayment receipt is removed together with the plan copy.
      receipt.feePaymentId = existing.feePaymentId || "";
    }
    // Manual receipt overrides the imported copy so itemisation is preserved.
    merged.set(key, receipt);
  }

  const receipts = [...merged.values()].sort((a, b) => {
    const da = a.paymentDate ? new Date(a.paymentDate).getTime() : 0;
    const db = b.paymentDate ? new Date(b.paymentDate).getTime() : 0;
    return db - da;
  });

  const admissionFeePaid = receipts.reduce((sum, receipt) => sum + receipt.admissionFeePaid, 0);
  const installmentFeePaid = receipts.reduce((sum, receipt) => sum + receipt.installmentFeePaid, 0);
  const coursePaid = receipts.reduce((sum, receipt) => sum + receipt.mainFeePaid, 0);
  const otherFees = receipts.reduce<OtherFees>((sum, receipt) => {
    for (const head of OTHER_FEE_HEADS) {
      const key = head.key as OtherFeeKey;
      sum[key] += receipt.otherFees[key];
    }
    sum.legacyOther += receipt.otherFees.legacyOther;
    return sum;
  }, emptyOtherFees());

  const registrationCharges = otherFees.registrationFee;
  const idCardCharges = otherFees.idCard;
  const lateFine = otherFees.lateFine;
  const labCharges = otherFees.labCharge;
  const examCharges = otherFees.examFee;
  const kitsCharges = otherFees.kits;
  const certificateCorrectionCharges = otherFees.certificateCorrection;
  const otherCharges = otherFees.legacyOther;
  const totalInstituteExtras = sumOtherFees(otherFees);

  const payable = Math.max(0, courseFeeTotal - discount);
  const due = Math.max(0, payable - coursePaid);
  const feeStatus: StudentFeeSummary["feeStatus"] =
    payable <= 0
      ? coursePaid > 0
        ? "Paid"
        : "Not Paid"
      : due <= 0
        ? "Paid"
        : coursePaid > 0
          ? "Partial"
          : "Not Paid";

  return {
    courseFeeTotal,
    discount,
    payable,
    coursePaid,
    due,
    feeStatus,
    admissionFeePaid,
    installmentFeePaid,
    mainFeePaid: coursePaid,
    otherFees,
    otherFeesTotal: totalInstituteExtras,
    otherFeesDue: 0,
    registrationCharges,
    idCardCharges,
    lateFine,
    lateFinePaid: lateFine,
    labCharges,
    examCharges,
    kitsCharges,
    certificateCorrectionCharges,
    otherCharges,
    totalInstituteExtras,
    totalCollected: coursePaid + totalInstituteExtras,
    admissionFee: plan?.admissionFee ?? rule.admissionFee,
    totalFeeWithoutDiscount: courseFeeTotal,
    receipts,
    duplicateReceiptCount,
    plan,
    installments: [],
  };
}

/** Split a list of fee items into the two accounting buckets. */
export function splitFeeItems(items: NormalizedFeeItem[]): {
  courseFee: number;
  instituteExtra: number;
  byPurpose: Record<string, number>;
} {
  const byPurpose: Record<string, number> = {};
  let courseFee = 0;
  let instituteExtra = 0;
  for (const item of items) {
    byPurpose[item.purpose] = (byPurpose[item.purpose] ?? 0) + item.amount;
    if (item.feeBucket === "COURSE_FEE") courseFee += item.amount;
    else instituteExtra += item.amount;
  }
  return { courseFee, instituteExtra, byPurpose };
}
