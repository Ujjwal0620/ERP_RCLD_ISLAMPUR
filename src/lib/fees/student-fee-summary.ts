import {
  canonicalPurpose,
  resolveFeeBucket,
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
  paidAt?: unknown;
  amountPaid?: unknown;
  amount?: unknown;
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
  courseFeePaid: number;
  instituteExtraPaid: number;
  bucket: FeeBucket | "MIXED";
  installmentMonth: string;
  paymentMode: string;
  referenceNumber: string;
  note: string;
  duplicateCount: number;
};

export type StudentFeeSummary = {
  courseFeeTotal: number;
  discount: number;
  payable: number;
  coursePaid: number;
  due: number;
  feeStatus: "Paid" | "Partial" | "Not Paid";
  registrationCharges: number;
  idCardCharges: number;
  lateFine: number;
  labCharges: number;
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

export function receiptDedupKey(record: PaymentRecordInput): string {
  const stCode = normalizeFeeStCode(record.normalizedStCode || record.stCode);
  const mrNo =
    normalizeReceiptNo(record.normalizedMrNo) ||
    normalizeReceiptNo(record.mrNo) ||
    normalizeReceiptNo(record.receiptNo);
  if (mrNo) return `${stCode}|${mrNo}`;
  const date = record.paymentDate ? new Date(String(record.paymentDate)).toISOString().slice(0, 10) : "";
  return `${stCode}|${date}|${Math.round(Number(record.amountPaid ?? record.amount ?? 0) * 100)}`;
}

const number = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

function fromBreakup(breakup: Record<string, unknown> | null | undefined): NormalizedFeeItem[] {
  if (!breakup) return [];
  const items: NormalizedFeeItem[] = [];
  const push = (purpose: string, amount: number) => {
    if (amount > 0) {
      items.push({
        purpose: canonicalPurpose(purpose),
        type: purpose,
        feeBucket: resolveFeeBucket(purpose),
        amount,
        installmentMonth: "",
      });
    }
  };
  push("Admission Fee", number(breakup.admissionFee));
  push("Installment", number(breakup.installment));
  push("Course Fee", number(breakup.courseFee));
  push("Registration Fee", number(breakup.registrationFee));
  push("ID Card Fee", number(breakup.idCardFee));
  push("Lab Charge", number(breakup.labCharge));
  push("Late Fine", number(breakup.lateFine));
  push("Other", number(breakup.other));
  return items;
}

function normalizeItems(record: PaymentRecordInput, isImport: boolean): NormalizedFeeItem[] {
  if (Array.isArray(record.items) && record.items.length) {
    const items = record.items
      .map((item) => {
        const amount = number(item.amount);
        if (amount <= 0) return null;
        const purpose = canonicalPurpose(item.purpose ?? item.type);
        return {
          purpose,
          type: String(item.type ?? item.purpose ?? purpose),
          feeBucket: resolveFeeBucket(item.feeBucket ?? purpose),
          amount,
          installmentMonth: String(item.installmentMonth ?? ""),
        } satisfies NormalizedFeeItem;
      })
      .filter((item): item is NormalizedFeeItem => Boolean(item));
    if (items.length) return items;
  }

  const fromBreakupItems = fromBreakup(record.breakup);
  if (fromBreakupItems.length) return fromBreakupItems;

  const amount = number(record.amountPaid ?? record.amount);
  if (amount <= 0) return [];

  // Legacy imported fee rows with no breakup default to a course-fee
  // installment. Manual rows with no breakdown default to Other.
  if (isImport) {
    return [
      {
        purpose: "Installment",
        type: "Installment",
        feeBucket: "COURSE_FEE",
        amount,
        installmentMonth: String(record.installmentMonth ?? ""),
      },
    ];
  }
  return [
    {
      purpose: "Other",
      type: "Other",
      feeBucket: "INSTITUTE_EXTRA",
      amount,
      installmentMonth: String(record.installmentMonth ?? ""),
    },
  ];
}

function toReceipt(record: PaymentRecordInput, isImport: boolean): UnifiedReceipt {
  const items = normalizeItems(record, isImport);
  const courseFeePaid = items
    .filter((item) => item.feeBucket === "COURSE_FEE")
    .reduce((sum, item) => sum + item.amount, 0);
  const instituteExtraPaid = items
    .filter((item) => item.feeBucket === "INSTITUTE_EXTRA")
    .reduce((sum, item) => sum + item.amount, 0);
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
    id: String(record.id ?? record._id ?? receiptDedupKey(record)),
    stCode: normalizeFeeStCode(record.normalizedStCode || record.stCode),
    mrNo,
    normalizedMrNo: normalizeReceiptNo(record.normalizedMrNo) || normalizeReceiptNo(mrNo),
    paymentDate:
      paymentDate && !Number.isNaN(paymentDate.getTime()) ? paymentDate.toISOString() : null,
    amount: courseFeePaid + instituteExtraPaid,
    course: String(record.course ?? ""),
    source: isImport ? "IMPORT" : "MANUAL",
    items,
    courseFeePaid,
    instituteExtraPaid,
    bucket,
    installmentMonth: String(record.installmentMonth ?? ""),
    paymentMode: String(record.paymentMethod ?? record.paymentMode ?? "Cash"),
    referenceNumber: String(record.referenceNumber ?? ""),
    note: String(record.note ?? ""),
    duplicateCount: 1,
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
    const receipt = toReceipt(record, true);
    const key = receiptDedupKey(record);
    const existing = merged.get(key);
    if (existing) {
      existing.duplicateCount += 1;
      duplicateReceiptCount += 1;
    } else {
      merged.set(key, receipt);
    }
  }

  for (const record of input.manualPayments ?? []) {
    const receipt = toReceipt(record, false);
    const key = receiptDedupKey(record);
    const existing = merged.get(key);
    if (existing) {
      existing.duplicateCount += 1;
      duplicateReceiptCount += 1;
    }
    // Manual receipt overrides the imported copy so itemisation is preserved.
    merged.set(key, receipt);
  }

  const receipts = [...merged.values()].sort((a, b) => {
    const da = a.paymentDate ? new Date(a.paymentDate).getTime() : 0;
    const db = b.paymentDate ? new Date(b.paymentDate).getTime() : 0;
    return db - da;
  });

  const sumBucket = (purpose: FeePurpose) =>
    receipts.reduce(
      (sum, receipt) =>
        sum +
        receipt.items
          .filter((item) => item.purpose === purpose)
          .reduce((inner, item) => inner + item.amount, 0),
      0,
    );

  const coursePaid = receipts.reduce((sum, receipt) => sum + receipt.courseFeePaid, 0);
  const registrationCharges = sumBucket("Registration Fee");
  const idCardCharges = sumBucket("ID Card Fee");
  const lateFine = sumBucket("Late Fine");
  const labCharges = sumBucket("Lab Charge");
  const otherCharges = sumBucket("Other");
  const totalInstituteExtras =
    registrationCharges + idCardCharges + lateFine + labCharges + otherCharges;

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
    registrationCharges,
    idCardCharges,
    lateFine,
    labCharges,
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
