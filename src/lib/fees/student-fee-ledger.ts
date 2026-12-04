import {
  OTHER_FEE_HEADS,
  calculateLateFine,
  normalizeFeePayment,
  normalizeFeeSettings,
  sumOtherFees,
  type FeePaymentLike,
  type FeeSettingsInput,
  type LateFineWaiver,
  type OtherFeeKey,
  type OtherFees,
} from "@/lib/fees/fee-ledger";
import { istDateKey } from "@/lib/ist-date";

/**
 * Additive student fee ledger.
 *
 * Course Fee is reduced ONLY by Admission Fee + Installment (`mainFeeTotal`).
 * Institute extras (the 7 "Others" heads) are tracked separately and never
 * touch the course balance. Legacy receipts that predate the structured split
 * are read through the same safe fallbacks used by the student summary, so
 * historical balances stay exactly as they were.
 */

export type LedgerCharge = {
  head: unknown;
  amount: unknown;
  waived?: unknown;
  note?: unknown;
};

export type LedgerPayment = FeePaymentLike & {
  mrNo?: unknown;
  source?: unknown;
  course?: unknown;
  referenceNumber?: unknown;
  note?: unknown;
  lateFineMonthsPaid?: unknown;
};

export type OtherHeadLedgerRow = {
  key: OtherFeeKey;
  label: string;
  assessed: number;
  waived: number;
  paid: number;
  due: number;
};

export type LateFineMonthLedgerRow = {
  monthKey: string;
  label: string;
  amount: number;
  waived: number;
  paid: number;
  due: number;
  status: "Paid" | "Waived" | "Unpaid";
  isCurrentMonth: boolean;
};

export type LateFineLedger = {
  months: LateFineMonthLedgerRow[];
  totalAssessed: number;
  totalWaived: number;
  totalPaid: number;
  totalDue: number;
  unpaidMonths: number;
};

export type LedgerReceipt = {
  id: string;
  mrNo: string;
  paymentDateKey: string;
  course: string;
  paymentMode: string;
  admissionFee: number;
  installmentFee: number;
  mainFeeTotal: number;
  otherFees: OtherFees;
  otherFeesTotal: number;
  total: number;
  items: Array<{ purpose: string; amount: number; feeBucket: string }>;
  note: string;
  referenceNumber: string;
  source: string;
};

export type StudentFeeLedger = {
  course: {
    total: number;
    discount: number;
    payable: number;
    admissionFeePaid: number;
    installmentFeePaid: number;
    paid: number;
    due: number;
    status: "Paid" | "Partial" | "Not Paid";
  };
  others: OtherHeadLedgerRow[];
  othersTotals: { assessed: number; waived: number; paid: number; due: number };
  lateFine: LateFineLedger;
  totalMainPaid: number;
  totalOthersPaid: number;
  grandTotalPaid: number;
  grandTotalPayable: number;
  receipts: LedgerReceipt[];
  asOf: string;
};

const round = (value: number): number => Math.round(value * 100) / 100;

const money = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? round(parsed) : 0;
};

const headKeyByAlias: Record<string, OtherFeeKey> = {
  registrationfee: "registrationFee",
  registration: "registrationFee",
  regfee: "registrationFee",
  labcharge: "labCharge",
  lab: "labCharge",
  latefine: "lateFine",
  idcard: "idCard",
  examfee: "examFee",
  exam: "examFee",
  kits: "kits",
  kit: "kits",
  certificatecorrection: "certificateCorrection",
  certificate: "certificateCorrection",
};

export function resolveOtherHeadKey(value: unknown): OtherFeeKey {
  const raw = String(value ?? "").trim();
  const direct = OTHER_FEE_HEADS.find((head) => head.key === raw);
  if (direct) return direct.key;
  const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const alias = headKeyByAlias[slug];
  if (alias) return alias;
  const byLabel = OTHER_FEE_HEADS.find(
    (head) => head.label.toLowerCase().replace(/[^a-z0-9]+/g, "") === slug,
  );
  return byLabel?.key ?? "registrationFee";
}

function legacyFallbackFor(payment: LedgerPayment): "installment" | "other" {
  const source = String(payment.source ?? "").toUpperCase();
  if (source.includes("IMPORT") || source.includes("EXCEL")) return "installment";
  return "other";
}

export function buildStudentFeeLedger(input: {
  courseFeeTotal?: unknown;
  discount?: unknown;
  admissionDate?: unknown;
  status?: unknown;
  payments?: LedgerPayment[];
  waivers?: LateFineWaiver[];
  charges?: LedgerCharge[];
  planAssessed?: Partial<Record<OtherFeeKey, unknown>>;
  settings?: FeeSettingsInput | null;
  asOf?: unknown;
  /** Late fine computed by the shared `lib/feeCalculations` engine. */
  lateFineSection?: Omit<LateFineLedger, "unpaidMonths"> | null;
}): StudentFeeLedger {
  const settings = normalizeFeeSettings(input.settings);
  const asOf = istDateKey(input.asOf ?? new Date());
  const courseFeeTotal = money(input.courseFeeTotal);
  const discount = Math.min(courseFeeTotal, money(input.discount));
  const payable = Math.max(0, round(courseFeeTotal - discount));

  const receipts: LedgerReceipt[] = [];
  const othersPaid = {
    registrationFee: 0,
    labCharge: 0,
    lateFine: 0,
    idCard: 0,
    examFee: 0,
    kits: 0,
    certificateCorrection: 0,
  };
  let admissionFeePaid = 0;
  let installmentFeePaid = 0;
  let legacyOtherPaid = 0;

  for (const payment of input.payments ?? []) {
    const normalized = normalizeFeePayment(payment, { legacyFallback: legacyFallbackFor(payment) });
    admissionFeePaid += normalized.admissionFee;
    installmentFeePaid += normalized.installmentFee;
    legacyOtherPaid += normalized.otherFees.legacyOther;
    for (const head of OTHER_FEE_HEADS) othersPaid[head.key] += normalized.otherFees[head.key];
    receipts.push({
      id: String((payment as Record<string, unknown>)._id ?? (payment as Record<string, unknown>).id ?? ""),
      mrNo: String((payment as Record<string, unknown>).mrNo ?? ""),
      paymentDateKey: normalized.paymentDateKey,
      course: String((payment as Record<string, unknown>).course ?? ""),
      paymentMode: normalized.paymentMode,
      admissionFee: normalized.admissionFee,
      installmentFee: normalized.installmentFee,
      mainFeeTotal: normalized.mainFeeTotal,
      otherFees: normalized.otherFees,
      otherFeesTotal: normalized.otherFeesTotal,
      total: normalized.amountPaid,
      items: normalized.items.map((item) => ({
        purpose: item.purpose,
        amount: item.amount,
        feeBucket: item.feeBucket,
      })),
      note: String((payment as Record<string, unknown>).note ?? ""),
      referenceNumber: String((payment as Record<string, unknown>).referenceNumber ?? ""),
      source: String((payment as Record<string, unknown>).source ?? ""),
    });
  }
  receipts.sort((a, b) => b.paymentDateKey.localeCompare(a.paymentDateKey));
  admissionFeePaid = round(admissionFeePaid);
  installmentFeePaid = round(installmentFeePaid);
  const coursePaid = round(admissionFeePaid + installmentFeePaid);
  const courseDue = Math.max(0, round(payable - coursePaid));
  const courseStatus: StudentFeeLedger["course"]["status"] =
    payable <= 0 ? (coursePaid > 0 ? "Paid" : "Not Paid") : courseDue <= 0 ? "Paid" : coursePaid > 0 ? "Partial" : "Not Paid";

  const lateFine = input.lateFineSection ?? calculateLateFine({
    admissionDate: input.admissionDate,
    courseFeeTotal: payable,
    payments: receipts.map((receipt) => ({
      amount: receipt.mainFeeTotal,
      paymentDateKey: receipt.paymentDateKey,
    })),
    waivers: input.waivers,
    settings,
    asOf,
    status: input.status,
  });

  const assessedByHead = {
    registrationFee: money(input.planAssessed?.registrationFee),
    labCharge: 0,
    lateFine: lateFine.totalAssessed,
    idCard: money(input.planAssessed?.idCard),
    examFee: money(input.planAssessed?.examFee),
    kits: money(input.planAssessed?.kits),
    certificateCorrection: money(input.planAssessed?.certificateCorrection),
  } as Record<OtherFeeKey, number>;
  const waivedByHead = {
    registrationFee: 0,
    labCharge: 0,
    lateFine: lateFine.totalWaived,
    idCard: 0,
    examFee: 0,
    kits: 0,
    certificateCorrection: 0,
  } as Record<OtherFeeKey, number>;

  for (const charge of input.charges ?? []) {
    const head = resolveOtherHeadKey(charge.head);
    const amount = money(charge.amount);
    if (amount <= 0) continue;
    if (charge.waived === true) waivedByHead[head] += amount;
    else assessedByHead[head] += amount;
  }

  // Late fine paid is allocated FIFO (oldest overdue month first) so the month
  // badges can show which months are actually settled.
  let lateFineRemaining = money(othersPaid.lateFine);
  const monthRows: LateFineMonthLedgerRow[] = lateFine.months.map((month) => {
    const dueBeforePaid = Math.max(0, round(month.due));
    const paid = Math.min(lateFineRemaining, dueBeforePaid);
    lateFineRemaining = round(lateFineRemaining - paid);
    const due = Math.max(0, round(dueBeforePaid - paid));
    const status: LateFineMonthLedgerRow["status"] =
      due <= 0 ? (paid > 0 ? "Paid" : "Waived") : "Unpaid";
    return {
      monthKey: month.monthKey,
      label: month.label,
      amount: month.amount,
      waived: month.waived,
      paid,
      due,
      status,
      isCurrentMonth: month.isCurrentMonth,
    };
  });
  const lateFinePaid = money(othersPaid.lateFine);
  const lateFineDue = Math.max(0, round(lateFine.totalAssessed - lateFine.totalWaived - lateFinePaid));

  const otherHeadRows: OtherHeadLedgerRow[] = OTHER_FEE_HEADS.map((head) => {
    const assessed = round(assessedByHead[head.key]);
    const waived = round(Math.min(assessed, waivedByHead[head.key]));
    const paid = round(othersPaid[head.key]);
    const due = round(Math.max(0, assessed - waived - paid));
    return { key: head.key, label: head.label, assessed, waived, paid, due };
  });

  const othersTotals = otherHeadRows.reduce(
    (sum, row) => ({
      assessed: round(sum.assessed + row.assessed),
      waived: round(sum.waived + row.waived),
      paid: round(sum.paid + row.paid),
      due: round(sum.due + row.due),
    }),
    { assessed: 0, waived: 0, paid: 0, due: 0 },
  );

  const othersPaidTotal = round(sumOtherFees(othersPaid as Partial<OtherFees>) + legacyOtherPaid);

  return {
    course: {
      total: courseFeeTotal,
      discount,
      payable,
      admissionFeePaid,
      installmentFeePaid,
      paid: coursePaid,
      due: courseDue,
      status: courseStatus,
    },
    others: otherHeadRows,
    othersTotals,
    lateFine: {
      months: monthRows,
      totalAssessed: lateFine.totalAssessed,
      totalWaived: lateFine.totalWaived,
      totalPaid: lateFinePaid,
      totalDue: lateFineDue,
      unpaidMonths: monthRows.filter((month) => month.status === "Unpaid").length,
    },
    totalMainPaid: coursePaid,
    totalOthersPaid: othersPaidTotal,
    grandTotalPaid: round(coursePaid + othersPaidTotal),
    grandTotalPayable: round(courseDue + othersTotals.due),
    receipts,
    asOf,
  };
}
