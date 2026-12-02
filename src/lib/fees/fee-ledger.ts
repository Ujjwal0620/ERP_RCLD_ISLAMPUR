import { financialYearForIstDate, istDateKey } from "@/lib/ist-date";
import {
  canonicalPurpose,
  resolveFeeBucket,
  type FeeBucket,
  type FeePurpose,
} from "@/lib/student-import/course-fee-rules";

export const OTHER_FEE_HEADS = [
  { key: "registrationFee", label: "REGISTRATION FEE" },
  { key: "labCharge", label: "LAB CHARGE" },
  { key: "lateFine", label: "LATE FINE" },
  { key: "idCard", label: "ID CARD" },
  { key: "examFee", label: "EXAM FEE" },
  { key: "kits", label: "KITS" },
  { key: "certificateCorrection", label: "CERTIFICATE CORRECTION" },
] as const;

export type OtherFeeKey = (typeof OTHER_FEE_HEADS)[number]["key"];
export type OtherFees = Record<OtherFeeKey, number> & { legacyOther: number };

export const OTHER_FEE_LABELS: Record<OtherFeeKey, string> = {
  registrationFee: "REGISTRATION FEE",
  labCharge: "LAB CHARGE",
  lateFine: "LATE FINE",
  idCard: "ID CARD",
  examFee: "EXAM FEE",
  kits: "KITS",
  certificateCorrection: "CERTIFICATE CORRECTION",
};

export const DEFAULT_LATE_FINE_AMOUNT_PER_MONTH = 50;
export const DEFAULT_LATE_FINE_CUTOFF_DAY = 10;

export type FeeSettingsInput = {
  lateFineAmountPerMonth?: unknown;
  lateFineCutoffDay?: unknown;
  otherFeeHeads?: unknown;
};

export type NormalizedFeeSettings = {
  lateFineAmountPerMonth: number;
  lateFineCutoffDay: number;
  otherFeeHeads: Array<{ key: string; label: string; active: boolean; order: number }>;
};

export type LedgerFeeItem = {
  purpose: FeePurpose;
  type: string;
  feeBucket: FeeBucket;
  amount: number;
  installmentMonth: string;
};

export type FeePaymentLike = {
  amountPaid?: unknown;
  amtPaid?: unknown;
  totalAmount?: unknown;
  admissionFee?: unknown;
  installmentFee?: unknown;
  mainFeeTotal?: unknown;
  otherFees?: unknown;
  otherFeesTotal?: unknown;
  lateFinePaid?: unknown;
  breakup?: unknown;
  items?: unknown;
  paymentDate?: unknown;
  paymentDateKey?: unknown;
  paymentMode?: unknown;
  paymentMethod?: unknown;
  installmentMonth?: unknown;
};

export type NormalizedFeePayment = {
  admissionFee: number;
  installmentFee: number;
  mainFeeTotal: number;
  otherFees: OtherFees;
  otherFeesTotal: number;
  lateFinePaid: number;
  amountPaid: number;
  paymentDateKey: string;
  paymentMode: string;
  paymentModeRaw: string;
  items: LedgerFeeItem[];
  isStructured: boolean;
};

export type FeePaymentFields = {
  admissionFee: number;
  installmentFee: number;
  mainFeeTotal: number;
  otherFees: OtherFees;
  otherFeesTotal: number;
  lateFinePaid: number;
  amountPaid: number;
  amtPaid: number;
  totalAmount: number;
  paymentDateKey: string;
  paymentMode: string;
  financialYear: string;
  feeBucket: FeeBucket | "MIXED";
  items: LedgerFeeItem[];
  breakup: {
    admissionFee: number;
    installment: number;
    courseFee: number;
    registrationFee: number;
    idCardFee: number;
    labCharge: number;
    lateFine: number;
    other: number;
  };
  isBalanced: boolean;
};

export type LateFinePayment = {
  amount?: unknown;
  paymentDate?: unknown;
  paymentDateKey?: unknown;
};

export type LateFineWaiver = {
  monthKey?: unknown;
  amount?: unknown;
  reason?: unknown;
};

export type LateFineMonthRow = {
  monthKey: string;
  label: string;
  amount: number;
  waived: number;
  due: number;
  outstanding: number;
  paidAtCutoff: number;
  isCurrentMonth: boolean;
};

export type LateFineResult = {
  months: LateFineMonthRow[];
  totalAssessed: number;
  totalWaived: number;
  totalDue: number;
};

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

const numberValue = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const positiveMoney = (value: unknown): number => Math.max(0, roundMoney(numberValue(value)));

const hasOwn = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);

export function emptyOtherFees(): OtherFees {
  return {
    registrationFee: 0,
    labCharge: 0,
    lateFine: 0,
    idCard: 0,
    examFee: 0,
    kits: 0,
    certificateCorrection: 0,
    legacyOther: 0,
  };
}

export function sumOtherFees(otherFees: Partial<OtherFees> | null | undefined): number {
  const fees = otherFees ?? {};
  return roundMoney(
    OTHER_FEE_HEADS.reduce((sum, head) => sum + positiveMoney(fees[head.key]), 0) +
      positiveMoney(fees.legacyOther),
  );
}

const otherFeeAliases: Record<string, keyof OtherFees> = {
  registrationfee: "registrationFee",
  registration: "registrationFee",
  regfee: "registrationFee",
  labcharge: "labCharge",
  labfee: "labCharge",
  lab: "labCharge",
  latefine: "lateFine",
  latefee: "lateFine",
  latecharge: "lateFine",
  idcard: "idCard",
  idcardfee: "idCard",
  examfee: "examFee",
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

const aliasKey = (value: string): string => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");

export function normalizeOtherFees(input: unknown): OtherFees {
  const fees = emptyOtherFees();
  if (!input || typeof input !== "object" || Array.isArray(input)) return fees;
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const target = otherFeeAliases[aliasKey(key)];
    if (!target) continue;
    fees[target] = roundMoney(fees[target] + positiveMoney(value));
  }
  return fees;
}

export function normalizePaymentMode(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "UNKNOWN";
  if (/cash/i.test(raw)) return "CASH";
  if (/bank|upi|card|cheque|check|draft|dd|neft|imps|rtgs|online|transfer/i.test(raw)) return "BANK";
  return "UNKNOWN";
}

export function normalizeFeeSettings(input?: FeeSettingsInput | null): NormalizedFeeSettings {
  const cutoff = Math.floor(numberValue(input?.lateFineCutoffDay));
  return {
    lateFineAmountPerMonth: positiveMoney(
      input?.lateFineAmountPerMonth ?? DEFAULT_LATE_FINE_AMOUNT_PER_MONTH,
    ),
    lateFineCutoffDay:
      Number.isFinite(cutoff) && cutoff >= 1 && cutoff <= 31 ? cutoff : DEFAULT_LATE_FINE_CUTOFF_DAY,
    otherFeeHeads: Array.isArray(input?.otherFeeHeads)
      ? (input?.otherFeeHeads as Array<Record<string, unknown>>).map((head, index) => ({
          key: String(head.key ?? `other-${index + 1}`),
          label: String(head.label ?? head.key ?? `Other ${index + 1}`),
          active: head.active !== false,
          order: numberValue(head.order) || index + 1,
        }))
      : OTHER_FEE_HEADS.map((head, index) => ({
          key: head.key,
          label: head.label,
          active: true,
          order: index + 1,
        })),
  };
}

function itemsFromParts(
  admissionFee: number,
  installmentFee: number,
  otherFees: OtherFees,
  installmentMonth: string,
): LedgerFeeItem[] {
  const items: LedgerFeeItem[] = [];
  const push = (purpose: FeePurpose, amount: number, label: string = purpose) => {
    if (amount <= 0) return;
    items.push({
      purpose,
      type: label,
      feeBucket: resolveFeeBucket(purpose),
      amount,
      installmentMonth,
    });
  };
  push("Admission Fee", admissionFee);
  push("Installment", installmentFee);
  for (const head of OTHER_FEE_HEADS) {
    push(canonicalPurpose(head.label), otherFees[head.key], head.label);
  }
  push("Other", otherFees.legacyOther, "Other");
  return items;
}

function partsFromItems(items: unknown): {
  admissionFee: number;
  installmentFee: number;
  otherFees: OtherFees;
} {
  const parts = { admissionFee: 0, installmentFee: 0, otherFees: emptyOtherFees() };
  if (!Array.isArray(items)) return parts;
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const amount = positiveMoney(item.amount);
    if (amount <= 0) continue;
    const purpose = canonicalPurpose(item.purpose ?? item.type);
    if (purpose === "Admission Fee") parts.admissionFee += amount;
    else if (purpose === "Installment" || purpose === "Course Fee" || purpose === "Tuition Fee") {
      parts.installmentFee += amount;
    } else if (purpose === "Registration Fee") parts.otherFees.registrationFee += amount;
    else if (purpose === "Lab Charge") parts.otherFees.labCharge += amount;
    else if (purpose === "Late Fine") parts.otherFees.lateFine += amount;
    else if (purpose === "ID Card Fee") parts.otherFees.idCard += amount;
    else if (purpose === "Exam Fee") parts.otherFees.examFee += amount;
    else if (purpose === "Kits") parts.otherFees.kits += amount;
    else if (purpose === "Certificate Correction") parts.otherFees.certificateCorrection += amount;
    else parts.otherFees.legacyOther += amount;
  }
  parts.admissionFee = roundMoney(parts.admissionFee);
  parts.installmentFee = roundMoney(parts.installmentFee);
  return parts;
}

function partsFromBreakup(input: unknown): {
  admissionFee: number;
  installmentFee: number;
  otherFees: OtherFees;
} {
  const parts = { admissionFee: 0, installmentFee: 0, otherFees: emptyOtherFees() };
  if (!input || typeof input !== "object" || Array.isArray(input)) return parts;
  const breakup = input as Record<string, unknown>;
  parts.admissionFee = positiveMoney(breakup.admissionFee);
  parts.installmentFee = roundMoney(
    positiveMoney(breakup.installment) +
      positiveMoney(breakup.courseFee) +
      positiveMoney(breakup.tuitionFee),
  );
  parts.otherFees.registrationFee = positiveMoney(breakup.registrationFee);
  parts.otherFees.labCharge = positiveMoney(breakup.labCharge);
  parts.otherFees.lateFine = positiveMoney(breakup.lateFine ?? breakup.lateCharge);
  parts.otherFees.idCard = positiveMoney(breakup.idCardFee ?? breakup.idCard);
  parts.otherFees.examFee = positiveMoney(breakup.examFee);
  parts.otherFees.kits = positiveMoney(breakup.kits);
  parts.otherFees.certificateCorrection = positiveMoney(breakup.certificateCorrection);
  parts.otherFees.legacyOther = positiveMoney(breakup.other);
  return parts;
}

export function normalizeFeePayment(
  payment: FeePaymentLike,
  options?: { legacyFallback?: "installment" | "other" },
): NormalizedFeePayment {
  const rawMode = String(payment.paymentMode ?? payment.paymentMethod ?? "").trim();
  const explicitTotal = positiveMoney(
    payment.amtPaid ?? payment.totalAmount ?? payment.amountPaid,
  );
  const isStructured =
    payment.admissionFee !== undefined ||
    payment.installmentFee !== undefined ||
    payment.mainFeeTotal !== undefined ||
    (payment.otherFees !== undefined && payment.otherFees !== null);

  let parts: { admissionFee: number; installmentFee: number; otherFees: OtherFees };
  if (isStructured) {
    parts = {
      admissionFee: positiveMoney(payment.admissionFee),
      installmentFee: positiveMoney(payment.installmentFee),
      otherFees: normalizeOtherFees(payment.otherFees),
    };
    if (!payment.otherFees) {
      const legacy = partsFromBreakup(payment.breakup);
      parts.otherFees = legacy.otherFees;
      if (parts.admissionFee <= 0) parts.admissionFee = legacy.admissionFee;
      if (parts.installmentFee <= 0) parts.installmentFee = legacy.installmentFee;
    }
    if (parts.admissionFee <= 0 && parts.installmentFee <= 0) {
      const fromItems = partsFromItems(payment.items);
      parts.admissionFee = fromItems.admissionFee;
      parts.installmentFee = fromItems.installmentFee;
    }
  } else if (payment.breakup) {
    parts = partsFromBreakup(payment.breakup);
  } else if (Array.isArray(payment.items) && payment.items.length) {
    parts = partsFromItems(payment.items);
  } else {
    parts = {
      admissionFee: 0,
      installmentFee: options?.legacyFallback === "other" ? 0 : explicitTotal,
      otherFees: emptyOtherFees(),
    };
    if (options?.legacyFallback === "other") parts.otherFees.legacyOther = explicitTotal;
  }

  const mainFeeTotal = roundMoney(parts.admissionFee + parts.installmentFee);
  const otherFeesTotal = sumOtherFees(parts.otherFees);
  const computedTotal = roundMoney(mainFeeTotal + otherFeesTotal);
  const amountPaid = explicitTotal > 0 ? explicitTotal : computedTotal;
  const paymentDateKey = String(payment.paymentDateKey ?? "") || istDateKey(payment.paymentDate);

  return {
    admissionFee: roundMoney(parts.admissionFee),
    installmentFee: roundMoney(parts.installmentFee),
    mainFeeTotal,
    otherFees: parts.otherFees,
    otherFeesTotal,
    lateFinePaid: positiveMoney(parts.otherFees.lateFine),
    amountPaid,
    paymentDateKey,
    paymentMode: normalizePaymentMode(rawMode),
    paymentModeRaw: rawMode,
    items: itemsFromParts(
      roundMoney(parts.admissionFee),
      roundMoney(parts.installmentFee),
      parts.otherFees,
      String(payment.installmentMonth ?? ""),
    ),
    isStructured,
  };
}

export function buildFeePaymentFields(input: {
  admissionFee?: unknown;
  installmentFee?: unknown;
  otherFees?: unknown;
  amountPaid?: unknown;
  paymentDate?: unknown;
  paymentDateKey?: unknown;
  paymentMode?: unknown;
  installmentMonth?: unknown;
  items?: unknown;
  legacyFallback?: "installment" | "other";
}): FeePaymentFields {
  const normalized = normalizeFeePayment(
    {
      admissionFee: input.admissionFee,
      installmentFee: input.installmentFee,
      otherFees: input.otherFees,
      amountPaid: input.amountPaid,
      paymentDate: input.paymentDate,
      paymentDateKey: input.paymentDateKey,
      paymentMode: input.paymentMode,
      installmentMonth: input.installmentMonth,
      items: input.items,
    },
    { legacyFallback: input.legacyFallback },
  );
  const expected = roundMoney(normalized.mainFeeTotal + normalized.otherFeesTotal);
  const amountPaid = normalized.amountPaid;
  const isBalanced = Math.abs(expected - amountPaid) <= 0.5;
  const paymentDateKey =
    String(input.paymentDateKey ?? "") ||
    normalized.paymentDateKey ||
    (input.paymentDate ? istDateKey(input.paymentDate) : "");
  const mainFeeTotal = normalized.mainFeeTotal;
  const otherFeesTotal = normalized.otherFeesTotal;
  const hasMain = mainFeeTotal > 0;
  const hasOther = otherFeesTotal > 0;

  return {
    admissionFee: normalized.admissionFee,
    installmentFee: normalized.installmentFee,
    mainFeeTotal,
    otherFees: normalized.otherFees,
    otherFeesTotal,
    lateFinePaid: normalized.lateFinePaid,
    amountPaid,
    amtPaid: amountPaid,
    totalAmount: amountPaid,
    paymentDateKey,
    paymentMode: String(input.paymentMode ?? "").trim(),
    financialYear: paymentDateKey ? financialYearForIstDate(paymentDateKey) : "",
    feeBucket: hasMain && hasOther ? "MIXED" : hasOther ? "INSTITUTE_EXTRA" : "COURSE_FEE",
    items: normalized.items,
    breakup: {
      admissionFee: normalized.admissionFee,
      installment: normalized.installmentFee,
      courseFee: 0,
      registrationFee: normalized.otherFees.registrationFee,
      idCardFee: normalized.otherFees.idCard,
      labCharge: normalized.otherFees.labCharge,
      lateFine: normalized.otherFees.lateFine,
      other: normalized.otherFees.legacyOther,
    },
    isBalanced,
  };
}

function monthKeyFromDate(value: unknown): string {
  return istDateKey(value).slice(0, 7);
}

function addMonth(monthKey: string, amount: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month) return monthKey;
  const date = new Date(Date.UTC(year, month - 1 + amount, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month) return monthKey;
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function calculateLateFine(args: {
  admissionDate?: unknown;
  courseFeeTotal?: unknown;
  payments?: LateFinePayment[];
  waivers?: LateFineWaiver[];
  settings?: FeeSettingsInput | null;
  asOf?: unknown;
  status?: unknown;
}): LateFineResult {
  const settings = normalizeFeeSettings(args.settings);
  const amountPerMonth = positiveMoney(settings.lateFineAmountPerMonth);
  const cutoffDay = Math.max(1, Math.min(31, Math.floor(settings.lateFineCutoffDay)));
  const admissionKey = istDateKey(args.admissionDate);
  const asOfKey = istDateKey(args.asOf ?? new Date());
  const courseFeeTotal = positiveMoney(args.courseFeeTotal);
  const terminalStatus = /completed|complete|drop|left|passed|cancel|inactive/i.test(
    String(args.status ?? ""),
  );

  if (!admissionKey || !asOfKey || courseFeeTotal <= 0 || amountPerMonth <= 0 || terminalStatus) {
    return { months: [], totalAssessed: 0, totalWaived: 0, totalDue: 0 };
  }

  const payments = (args.payments ?? [])
    .map((payment) => ({
      amount: positiveMoney(payment.amount),
      dateKey: String(payment.paymentDateKey ?? "") || istDateKey(payment.paymentDate),
    }))
    .filter((payment) => payment.amount > 0 && payment.dateKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const waiverByMonth = new Map<string, number>();
  for (const waiver of args.waivers ?? []) {
    const monthKey = String(waiver.monthKey ?? "");
    if (!/^\d{4}-\d{2}$/.test(monthKey)) continue;
    waiverByMonth.set(
      monthKey,
      roundMoney((waiverByMonth.get(monthKey) ?? 0) + positiveMoney(waiver.amount)),
    );
  }

  const asOfMonth = asOfKey.slice(0, 7);
  const asOfDay = Number(asOfKey.slice(8, 10));
  const admissionDay = Number(admissionKey.slice(8, 10));
  let cursor = admissionKey.slice(0, 7);
  if (admissionDay > cutoffDay) cursor = addMonth(cursor, 1);

  const months: LateFineMonthRow[] = [];
  let totalAssessed = 0;
  let totalWaived = 0;
  let totalDue = 0;

  while (cursor <= asOfMonth) {
    const isCurrentMonth = cursor === asOfMonth;
    if (isCurrentMonth && asOfDay <= cutoffDay) break;

    const cutoffKey = `${cursor}-${String(cutoffDay).padStart(2, "0")}`;
    const paidAtCutoff = roundMoney(
      payments
        .filter((payment) => payment.dateKey <= cutoffKey)
        .reduce((sum, payment) => sum + payment.amount, 0),
    );
    const outstanding = Math.max(0, roundMoney(courseFeeTotal - paidAtCutoff));
    if (outstanding <= 0.5) break;

    const waived = Math.min(amountPerMonth, waiverByMonth.get(cursor) ?? 0);
    const due = Math.max(0, roundMoney(amountPerMonth - waived));
    months.push({
      monthKey: cursor,
      label: monthLabel(cursor),
      amount: amountPerMonth,
      waived,
      due,
      outstanding,
      paidAtCutoff,
      isCurrentMonth,
    });
    totalAssessed = roundMoney(totalAssessed + amountPerMonth);
    totalWaived = roundMoney(totalWaived + waived);
    totalDue = roundMoney(totalDue + due);
    cursor = addMonth(cursor, 1);
  }

  return { months, totalAssessed, totalWaived, totalDue };
}
