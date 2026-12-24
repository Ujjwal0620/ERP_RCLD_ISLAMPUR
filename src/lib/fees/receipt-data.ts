import { istDateKey } from "@/lib/ist-date";
import { normalizeFeePayment, sumOtherFees, type OtherFees } from "@/lib/fees/fee-ledger";
import { normalizeFeeStCode } from "@/lib/fees/student-fee-summary";

export type ReceiptCopyMode = "single" | "double";

export type ReceiptRowLike = {
  id?: string;
  feePaymentId?: string;
  planPaymentId?: string;
  mrNo?: string;
  paymentDate?: string | Date | null;
  amountPaid?: number;
  course?: string;
  admissionFee?: number;
  installmentFee?: number;
  otherFees?: Partial<OtherFees> & { legacyOther?: number };
  otherFeesTotal?: number;
  breakup?: {
    admissionFee?: number;
    installment?: number;
    courseFee?: number;
    registrationFee?: number;
    idCardFee?: number;
    labCharge?: number;
    lateFine?: number;
    examFee?: number;
    kits?: number;
    certificateCorrection?: number;
    other?: number;
  };
  installmentMonth?: string;
  paymentMode?: string;
  referenceNumber?: string;
  transactionId?: string;
  note?: string;
  createdAt?: string | Date | null;
};

export type StudentFeeReceiptData = {
  studentName: string;
  stCode: string;
  courseName: string;
  courseDuration: string;
  paymentDate: string | Date | null;
  receiptNo: string;
  courseFee: number;
  feesPaidTillDate: number;
  amountDue: number;
  paymentMode: string;
  transactionId: string;
  installmentMonth: string;
  admissionFee: number;
  installmentFee: number;
  registrationFee: number;
  labCharge: number;
  lateFine: number;
  idCard: number;
  examFee: number;
  kits: number;
  certificateCorrection: number;
  legacyOther: number;
  legacyOtherLabel?: string;
  totalAmount: number;
  note: string;
};

const money = (value: unknown) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : 0;
};

export function formatReceiptDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  const text = String(value);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]} / ${match[2]} / ${match[1]}`;
  const d = value instanceof Date ? value : new Date(text);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")} / ${get("month")} / ${get("year")}`;
}

export function formatINRReceipt(value: number): string {
  const n = money(value);
  if (n <= 0) return "";
  return `₹ ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n)}`;
}

export function formatINRAlways(value: number): string {
  const n = money(value);
  return `₹ ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n)}`;
}

export function normalizeReceiptMode(value: unknown): "CASH" | "ONLINE" | string {
  const raw = String(value ?? "").trim();
  if (!raw) return "CASH";
  return /cash/i.test(raw) ? "CASH" : raw.toUpperCase();
}

function rowDateSortKey(row: ReceiptRowLike): string {
  const raw = row.paymentDate;
  const text = String(raw ?? "");
  const iso = text.match(/^\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  const d = raw instanceof Date ? raw : new Date(text);
  if (Number.isNaN(d.getTime())) return "9999-99-99";
  return istDateKey(d);
}

function rowCreatedSortKey(row: ReceiptRowLike): string {
  const raw = row.createdAt;
  if (!raw) return "";
  const d = raw instanceof Date ? raw : new Date(String(raw));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

export function mainFeeFromRow(row: ReceiptRowLike): { admissionFee: number; installmentFee: number } {
  const normalized = normalizeFeePayment({
    amountPaid: row.amountPaid,
    admissionFee: row.admissionFee ?? row.breakup?.admissionFee,
    installmentFee: row.installmentFee ?? row.breakup?.installment ?? row.breakup?.courseFee,
    otherFees: row.otherFees ?? {
      registrationFee: row.breakup?.registrationFee,
      labCharge: row.breakup?.labCharge,
      lateFine: row.breakup?.lateFine,
      idCard: row.breakup?.idCardFee,
      examFee: row.breakup?.examFee,
      kits: row.breakup?.kits,
      certificateCorrection: row.breakup?.certificateCorrection,
      legacyOther: row.breakup?.other,
    },
    breakup: row.breakup as never,
    paymentDate: row.paymentDate ?? undefined,
    installmentMonth: row.installmentMonth,
  }, { legacyFallback: "installment" });
  return {
    admissionFee: money(normalized.admissionFee),
    installmentFee: money(normalized.installmentFee),
  };
}

const OTHER_ALIASES: Record<string, keyof OtherFees> = {
  registrationfee: "registrationFee",
  registration: "registrationFee",
  registretion: "registrationFee",
  regfee: "registrationFee",
  reg: "registrationFee",
  labcharge: "labCharge",
  labfee: "labCharge",
  lab: "labCharge",
  latefine: "lateFine",
  latefee: "lateFine",
  latecharge: "lateFine",
  idcard: "idCard",
  idcardfee: "idCard",
  examfee: "examFee",
  examination: "examFee",
  exam: "examFee",
  kits: "kits",
  kit: "kits",
  certificatecorrection: "certificateCorrection",
  certificate: "certificateCorrection",
  correction: "certificateCorrection",
  other: "legacyOther",
  others: "legacyOther",
  misc: "legacyOther",
  legacyother: "legacyOther",
};

const aliasKey = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");

const MAIN_FEE_KEYS = new Set(["admissionfee", "admission", "installment", "coursefee", "tuitionfee", "mainfeetotal"]);

type OthersResult = OtherFees & { legacyLabels: string[] };

/**
 * Maps all 7 standard Others heads plus legacy/imported extra heads from
 * explicit fields, otherFees, breakup and items[]. Extra heads are preserved in
 * legacyOther so itemized amounts always sum identically to TOTAL.
 */
function othersFromRecord(row: ReceiptRowLike): OthersResult {
  const fees: OthersResult = {
    registrationFee: 0,
    labCharge: 0,
    lateFine: 0,
    idCard: 0,
    examFee: 0,
    kits: 0,
    certificateCorrection: 0,
    legacyOther: 0,
    legacyLabels: [],
  };
  const add = (key: string, amount: number, label?: string, strictAliasesOnly = false) => {
    const value = money(amount);
    if (value <= 0) return;
    const target = OTHER_ALIASES[aliasKey(key)];
    if (target) fees[target] = money(fees[target] + value);
    else if (!strictAliasesOnly) {
      fees.legacyOther = money(fees.legacyOther + value);
      if (label) fees.legacyLabels.push(label);
    }
  };
  const walk = (source: unknown, strictAliasesOnly = false) => {
    if (!source || typeof source !== "object") return;
    if (Array.isArray(source)) {
      for (const item of source) {
        if (!item || typeof item !== "object") continue;
        const record = item as Record<string, unknown>;
        const label = String(record.type ?? record.purpose ?? record.label ?? "");
        const key = aliasKey(label || String(record.purpose ?? "Other"));
        if (!MAIN_FEE_KEYS.has(key)) walk({ [label || String(record.purpose ?? "Other")]: record.amount }, false);
      }
      return;
    }
    for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
      if (value && typeof value === "object" && !Array.isArray(value) && (value as Record<string, unknown>).amount !== undefined) {
        continue;
      }
      if (value === null || value === undefined) continue;
      const amount = Number(value);
      if (Number.isFinite(amount) && amount > 0) add(key, amount, key, strictAliasesOnly);
    }
  };

  const direct = row as unknown as Record<string, unknown>;
  const hasOtherFees = Boolean(row.otherFees && typeof row.otherFees === "object" && !Array.isArray(row.otherFees));
  const hasBreakup = Boolean(row.breakup && typeof row.breakup === "object" && !Array.isArray(row.breakup));
  if (hasOtherFees) {
    walk(row.otherFees);
  } else if (hasBreakup) {
    walk(row.breakup, true);
  } else {
    for (const head of [
      "registrationFee", "labCharge", "lateFine", "idCard", "idCardFee",
      "examFee", "kits", "certificateCorrection", "legacyOther",
    ]) {
      if (direct[head] !== undefined) add(head, Number(direct[head] ?? 0));
    }
    if (Array.isArray(direct.items)) {
      for (const item of direct.items as Array<Record<string, unknown>>) {
        const label = String(item.purpose ?? item.type ?? item.label ?? "Other");
        if (!MAIN_FEE_KEYS.has(aliasKey(label))) add(label, Number(item.amount ?? 0), label);
      }
    }
  }
  return fees;
}

export function othersFromRow(row: ReceiptRowLike): OtherFees {
  const result = othersFromRecord(row);
  return {
    registrationFee: result.registrationFee,
    labCharge: result.labCharge,
    lateFine: result.lateFine,
    idCard: result.idCard,
    examFee: result.examFee,
    kits: result.kits,
    certificateCorrection: result.certificateCorrection,
    legacyOther: result.legacyOther,
  };
}

export function totalFromRow(row: ReceiptRowLike): number {
  const main = mainFeeFromRow(row);
  const others = othersFromRow(row);
  const total = money(main.admissionFee + main.installmentFee + sumOtherFees(others));
  if (total > 0) return total;
  return money(row.amountPaid);
}

/**
 * Cumulative course-fee paid (Admission + Installment only) up to and including
 * the target receipt. Rows are ordered by paymentDate then createdAt/mrNo/id so
 * reprinting an older receipt shows the running total as of that receipt.
 */
export function cumulativeCoursePaidTillReceipt(rows: ReceiptRowLike[], targetId: string): number {
  const sorted = [...rows].sort((a, b) => {
    const dk = rowDateSortKey(a).localeCompare(rowDateSortKey(b));
    if (dk !== 0) return dk;
    const ck = rowCreatedSortKey(a).localeCompare(rowCreatedSortKey(b));
    if (ck !== 0) return ck;
    const mr = String(a.mrNo ?? "").localeCompare(String(b.mrNo ?? ""), undefined, { numeric: true });
    if (mr !== 0) return mr;
    return String(a.id ?? "").localeCompare(String(b.id ?? ""));
  });
  let sum = 0;
  for (const row of sorted) {
    const main = mainFeeFromRow(row);
    sum = money(sum + main.admissionFee + main.installmentFee);
    const rid = String(row.id ?? row.feePaymentId ?? row.planPaymentId ?? "");
    if (rid === targetId) break;
  }
  // If target wasn't found (e.g. preview of unsaved receipt), return full sum.
  const found = sorted.some((r) => String(r.id ?? r.feePaymentId ?? r.planPaymentId ?? "") === targetId);
  return found ? sum : money(sorted.reduce((s, r) => {
    const m = mainFeeFromRow(r); return s + m.admissionFee + m.installmentFee;
  }, 0));
}

export function buildStudentFeeReceiptData(input: {
  row: ReceiptRowLike;
  allRows?: ReceiptRowLike[];
  studentName: string;
  stCode: string;
  courseName: string;
  courseDuration?: string;
  courseFee: number;
  /** When provided, overrides computed cumulative (useful for live preview). */
  feesPaidTillDateOverride?: number;
}): StudentFeeReceiptData {
  const main = mainFeeFromRow(input.row);
  const others = othersFromRecord(input.row);
  const totalAmount = totalFromRow(input.row);
  const courseFee = money(input.courseFee);
  const targetId = String(input.row.id ?? input.row.feePaymentId ?? input.row.planPaymentId ?? "");
  const feesPaidTillDate = money(
    input.feesPaidTillDateOverride ??
      (input.allRows && input.allRows.length
        ? cumulativeCoursePaidTillReceipt(input.allRows, targetId)
        : main.admissionFee + main.installmentFee)
  );
  const amountDue = Math.max(0, money(courseFee - feesPaidTillDate));

  return {
    studentName: String(input.studentName ?? "").trim(),
    stCode: normalizeFeeStCode(input.stCode),
    courseName: String(input.courseName ?? "").trim(),
    courseDuration: String(input.courseDuration ?? "").trim(),
    paymentDate: input.row.paymentDate ?? null,
    receiptNo: String(input.row.mrNo ?? "").trim(),
    courseFee,
    feesPaidTillDate,
    amountDue,
    paymentMode: normalizeReceiptMode(input.row.paymentMode),
    transactionId: String(input.row.transactionId ?? input.row.referenceNumber ?? "").trim(),
    installmentMonth: String(input.row.installmentMonth ?? "").trim(),
    admissionFee: main.admissionFee,
    installmentFee: main.installmentFee,
    registrationFee: money(others.registrationFee),
    labCharge: money(others.labCharge),
    lateFine: money(others.lateFine),
    idCard: money(others.idCard),
    examFee: money(others.examFee),
    kits: money(others.kits),
    certificateCorrection: money(others.certificateCorrection),
    legacyOther: money(others.legacyOther),
    legacyOtherLabel: others.legacyLabels.join(", "),
    totalAmount,
    note: String(input.row.note ?? "").trim(),
  };
}
