import { istDateKey, isIstDateKey } from "@/lib/ist-date";

/**
 * Shared, deterministic course-fee + late-fine engine.
 *
 * Everything in this module is pure: it never reads the clock unless the caller
 * omits `evaluationDate`, and it never touches the database. Dates are
 * normalised to IST `YYYY-MM-DD` / `YYYY-MM` strings before comparison so the
 * server and client always agree.
 *
 * Late-fine rule:
 *   - The admission month is never fined. The first eligible month is the next
 *     calendar month.
 *   - Eligible months are walked chronologically up to the evaluation date.
 *   - Paid installment months are skipped and do not increment the unpaid count.
 *   - Each unpaid month past the cutoff day becomes the next sequential unpaid
 *     month: fine = lateFinePerMonth * unpaidFineCount.
 *   - The total late fine already paid is applied oldest-first to those accrued
 *     fines. The remaining balance is the total late fine due.
 */

export interface FeeCalculationConfig {
  lateFinePerMonth: number;
  fineStartDay: number;
  monthlyInstallment: number;
  monthlyLabCharge: number;
}

export const DEFAULT_FEE_CONFIG: FeeCalculationConfig = {
  lateFinePerMonth: 50,
  fineStartDay: 11,
  monthlyInstallment: 0,
  monthlyLabCharge: 0,
};

export type MonthlyStatus = "PAID" | "FINE_SETTLED" | "OVERDUE" | "DUE" | "UPCOMING";

export type MonthlyStatusRow = {
  monthKey: string;
  monthLabel: string;
  shortLabel: string;
  dueDateKey: string;
  status: MonthlyStatus;
  isPaid: boolean;
  overdueMonths: number;
  lateFine: number;
  lateFinePaid: number;
  lateFineDue: number;
  installmentDue: number;
  labChargeDue: number;
  displayFine: string;
  formula: string;
};

export type MonthlyKPIs = {
  totalInstallmentDue: number;
  totalLateFine: number;
  totalLateFineDue: number;
  totalLateFinePaid: number;
  totalLateFineAccrued: number;
  totalLabChargeDue: number;
  totalPayable: number;
  unpaidMonthCount: number;
  paidMonthCount: number;
  overdueMonthCount: number;
};

export type CourseFeeSummary = {
  totalCourseFee: number;
  totalCourseFeePaid: number;
  totalCourseFeeDue: number;
};

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const MONTH_FULL_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

const pad2 = (value: number): string => String(value).padStart(2, "0");

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

function finiteNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function normalizeFeeConfig(
  input?: Partial<FeeCalculationConfig> | null,
): FeeCalculationConfig {
  const fineStartDay = Math.min(
    31,
    Math.max(1, Math.floor(finiteNumber(input?.fineStartDay, DEFAULT_FEE_CONFIG.fineStartDay))),
  );
  return {
    lateFinePerMonth: Math.max(
      0,
      roundMoney(finiteNumber(input?.lateFinePerMonth, DEFAULT_FEE_CONFIG.lateFinePerMonth)),
    ),
    fineStartDay,
    monthlyInstallment: Math.max(
      0,
      roundMoney(finiteNumber(input?.monthlyInstallment, DEFAULT_FEE_CONFIG.monthlyInstallment)),
    ),
    monthlyLabCharge: Math.max(
      0,
      roundMoney(finiteNumber(input?.monthlyLabCharge, DEFAULT_FEE_CONFIG.monthlyLabCharge)),
    ),
  };
}

export function toDateKey(value?: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "string" && isIstDateKey(value)) return value;
  return istDateKey(value);
}

export function toMonthKey(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (/^\d{4}-\d{2}$/.test(raw)) {
    const month = Number(raw.slice(5, 7));
    return month >= 1 && month <= 12 ? raw : "";
  }
  const dateKey = toDateKey(value);
  return dateKey ? dateKey.slice(0, 7) : "";
}

export function addMonths(monthKey: string, amount: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month) return monthKey;
  const date = new Date(Date.UTC(year, month - 1 + amount, 1));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}`;
}

export function monthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month || month < 1 || month > 12) return monthKey;
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

export function monthFullLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month || month < 1 || month > 12) return monthKey;
  return `${MONTH_FULL_NAMES[month - 1]} ${year}`;
}

function shortMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month || month < 1 || month > 12) return monthKey;
  return MONTH_NAMES[month - 1];
}

function normalizePaidMonths(paidMonths: unknown): Set<string> {
  const set = new Set<string>();
  if (!Array.isArray(paidMonths)) return set;
  for (const value of paidMonths) {
    const key = toMonthKey(value);
    if (key) set.add(key);
  }
  return set;
}

export function calculateCourseFeeSummary(input: {
  totalCourseFee?: unknown;
  totalCourseFeePaid?: unknown;
}): CourseFeeSummary {
  const totalCourseFee = Math.max(0, roundMoney(finiteNumber(input.totalCourseFee, 0)));
  const totalCourseFeePaid = Math.max(0, roundMoney(finiteNumber(input.totalCourseFeePaid, 0)));
  return {
    totalCourseFee,
    totalCourseFeePaid,
    totalCourseFeeDue: Math.max(0, roundMoney(totalCourseFee - totalCourseFeePaid)),
  };
}

export type MonthStatusResult = {
  status: MonthlyStatus;
  monthKey: string;
  overdueMonths: number;
  lateFine: number;
  lateFinePaid: number;
  lateFineDue: number;
  installmentDue: number;
  labChargeDue: number;
  displayFine: string;
  formula: string;
};

export function calculateMonthStatus(
  dueMonthKey: string,
  evaluationDate?: unknown,
  config?: Partial<FeeCalculationConfig> | null,
  isMonthPaid: boolean = false,
  unpaidFineCount: number = 0,
): MonthStatusResult {
  const cfg = normalizeFeeConfig(config);
  const dueKey = toMonthKey(dueMonthKey);
  const empty: MonthStatusResult = {
    status: isMonthPaid ? "PAID" : "UPCOMING",
    monthKey: dueKey,
    overdueMonths: 0,
    lateFine: 0,
    lateFinePaid: 0,
    lateFineDue: 0,
    installmentDue: 0,
    labChargeDue: 0,
    displayFine: "0",
    formula: "0",
  };
  if (!dueKey) return empty;

  const evalKey = toDateKey(evaluationDate) || toDateKey(new Date());
  if (!evalKey) return empty;

  const cutoffKey = `${dueKey}-${pad2(cfg.fineStartDay)}`;
  const isPastCutoff = evalKey >= cutoffKey;
  const accrued =
    !isMonthPaid && isPastCutoff && unpaidFineCount > 0
      ? roundMoney(cfg.lateFinePerMonth * unpaidFineCount)
      : 0;
  const formula = accrued > 0 ? `${cfg.lateFinePerMonth} × ${unpaidFineCount} = ${accrued}` : "0";

  return {
    ...empty,
    status: accrued > 0 ? "OVERDUE" : isMonthPaid ? "PAID" : isPastCutoff ? "DUE" : "DUE",
    overdueMonths: isMonthPaid ? 0 : unpaidFineCount,
    lateFine: accrued,
    lateFineDue: accrued,
    displayFine: formula,
    formula,
  };
}

export type BuildMonthlyInput = {
  admissionDate?: unknown;
  /** Explicit first schedule month (`YYYY-MM`); treated like the admission month. */
  startMonth?: string;
  /** Legacy fallback only: used when no admission/start month is supplied. */
  courseDurationMonths?: number;
  paidMonths?: unknown;
  evaluationDate?: unknown;
  config?: Partial<FeeCalculationConfig> | null;
  /** Explicit ordered schedule months (`YYYY-MM`); wins over start/duration. */
  months?: string[];
  /** Total late fine already paid across receipts (applied oldest-first). */
  lateFinePaid?: number;
};

export function getBillingMonths(input: {
  admissionDate?: unknown;
  startMonth?: string;
  courseDurationMonths?: number;
  evaluationDate?: unknown;
  config?: Partial<FeeCalculationConfig> | null;
}): string[] {
  const duration = Math.min(
    240,
    Math.max(1, Math.floor(finiteNumber(input.courseDurationMonths, 12))),
  );
  const evalMonth =
    toMonthKey(input.evaluationDate) || toMonthKey(new Date());

  let startKey =
    toMonthKey(input.startMonth) || toMonthKey(input.admissionDate);
  if (!startKey) {
    startKey = evalMonth ? addMonths(evalMonth, -(duration - 1)) : "";
  }
  if (!startKey) return [];

  const months: string[] = [];
  for (let index = 0; index < duration; index += 1) {
    months.push(addMonths(startKey, index));
  }
  return months;
}

function eligibleMonths(input: BuildMonthlyInput, evalMonth: string): string[] {
  if (Array.isArray(input.months) && input.months.length) {
    return input.months.map((month) => toMonthKey(month)).filter(Boolean);
  }

  const admissionMonth = toMonthKey(input.admissionDate);
  const startMonth = toMonthKey(input.startMonth);

  let startKey = "";
  if (admissionMonth) startKey = addMonths(admissionMonth, 1);
  else if (startMonth) startKey = addMonths(startMonth, 1);
  else {
    const duration = Math.min(
      240,
      Math.max(1, Math.floor(finiteNumber(input.courseDurationMonths, 12))),
    );
    startKey = evalMonth ? addMonths(evalMonth, -(duration - 1)) : "";
  }
  if (!startKey || !evalMonth || startKey > evalMonth) return [];

  const months: string[] = [];
  let cursor = startKey;
  let guard = 0;
  while (cursor <= evalMonth && guard < 240) {
    months.push(cursor);
    cursor = addMonths(cursor, 1);
    guard += 1;
  }
  return months;
}

export function buildMonthlyPaymentStatus(input: BuildMonthlyInput): MonthlyStatusRow[];
export function buildMonthlyPaymentStatus(
  courseDurationMonths: number,
  paidMonths?: unknown,
  evaluationDate?: unknown,
  config?: Partial<FeeCalculationConfig> | null,
): MonthlyStatusRow[];
export function buildMonthlyPaymentStatus(
  inputOrDuration: BuildMonthlyInput | number,
  ...legacyArgs: unknown[]
): MonthlyStatusRow[] {
  const input: BuildMonthlyInput =
    typeof inputOrDuration === "number"
      ? {
          courseDurationMonths: inputOrDuration,
          paidMonths: legacyArgs[0],
          evaluationDate: legacyArgs[1],
          config: legacyArgs[2] as Partial<FeeCalculationConfig> | null | undefined,
        }
      : inputOrDuration ?? {};

  const config = normalizeFeeConfig(input.config);
  const evalKey = toDateKey(input.evaluationDate) || toDateKey(new Date());
  const evalMonth = evalKey ? evalKey.slice(0, 7) : "";
  if (!evalMonth) return [];

  const paidSet = normalizePaidMonths(input.paidMonths);
  const months = eligibleMonths(input, evalMonth);

  let unpaidFineCount = 0;
  const rows: MonthlyStatusRow[] = months.map((monthKey) => {
    const cutoffDateKey = `${monthKey}-${pad2(config.fineStartDay)}`;
    const isPastCutoff = evalKey >= cutoffDateKey;
    const isPaid = paidSet.has(monthKey);
    const appliesFine = isPastCutoff && !isPaid;
    if (appliesFine) unpaidFineCount += 1;
    const unpaidIndex = appliesFine ? unpaidFineCount : 0;
    const accrued = appliesFine ? roundMoney(config.lateFinePerMonth * unpaidIndex) : 0;
    const formula = accrued > 0 ? `${config.lateFinePerMonth} × ${unpaidIndex} = ${accrued}` : "0";

    return {
      monthKey,
      monthLabel: monthLabel(monthKey),
      shortLabel: `${pad2(config.fineStartDay)}-${shortMonthLabel(monthKey)}`,
      dueDateKey: cutoffDateKey,
      status: isPaid ? "PAID" : isPastCutoff ? "OVERDUE" : "DUE",
      isPaid,
      overdueMonths: unpaidIndex,
      lateFine: accrued,
      lateFinePaid: 0,
      lateFineDue: accrued,
      installmentDue: 0,
      labChargeDue: 0,
      displayFine: formula,
      formula,
    };
  });

  // Apply the lump-sum late fine already paid oldest-first.
  let credit = Math.max(0, roundMoney(finiteNumber(input.lateFinePaid, 0)));
  for (const row of rows) {
    if (row.lateFine <= 0 || credit <= 0) continue;
    const allocated = Math.min(credit, row.lateFine);
    row.lateFinePaid = roundMoney(allocated);
    row.lateFineDue = roundMoney(row.lateFine - allocated);
    credit = roundMoney(credit - allocated);
  }

  for (const row of rows) {
    if (row.lateFineDue > 0) {
      row.status = "OVERDUE";
    } else if (row.lateFine > 0) {
      row.status = "FINE_SETTLED";
    } else {
      row.status = row.isPaid ? "PAID" : "DUE";
    }
    row.displayFine = row.formula;
  }

  return rows;
}

export function computeMonthlyKPIs(rows: MonthlyStatusRow[]): MonthlyKPIs {
  let totalInstallmentDue = 0;
  let totalLateFineAccrued = 0;
  let totalLateFinePaid = 0;
  let totalLateFineDue = 0;
  let totalLabChargeDue = 0;
  let unpaidMonthCount = 0;
  let paidMonthCount = 0;
  let overdueMonthCount = 0;

  for (const row of rows) {
    totalInstallmentDue += row.installmentDue;
    totalLateFineAccrued += row.lateFine;
    totalLateFinePaid += row.lateFinePaid;
    totalLateFineDue += row.lateFineDue;
    totalLabChargeDue += row.labChargeDue;
    if (row.isPaid) paidMonthCount += 1;
    else if (row.status !== "UPCOMING") unpaidMonthCount += 1;
    if (row.status === "OVERDUE") overdueMonthCount += 1;
  }

  totalInstallmentDue = roundMoney(totalInstallmentDue);
  totalLateFineAccrued = roundMoney(totalLateFineAccrued);
  totalLateFinePaid = roundMoney(totalLateFinePaid);
  totalLateFineDue = roundMoney(totalLateFineDue);
  totalLabChargeDue = roundMoney(totalLabChargeDue);

  return {
    totalInstallmentDue,
    totalLateFine: totalLateFineDue,
    totalLateFineDue,
    totalLateFinePaid,
    totalLateFineAccrued,
    totalLabChargeDue,
    totalPayable: roundMoney(
      totalInstallmentDue + totalLabChargeDue + totalLateFineDue,
    ),
    unpaidMonthCount,
    paidMonthCount,
    overdueMonthCount,
  };
}

/**
 * Marks the given months paid and recomputes the schedule. Used by client tables
 * after a successful payment so the UI updates without a page refresh.
 */
export function markMonthsPaid(
  rows: MonthlyStatusRow[],
  paidMonths: unknown,
  evaluationDate?: unknown,
  config?: Partial<FeeCalculationConfig> | null,
  lateFinePaid?: number,
): MonthlyStatusRow[] {
  const alreadyPaid = rows.filter((row) => row.isPaid).map((row) => row.monthKey);
  const nextPaid = new Set<string>([
    ...alreadyPaid,
    ...Array.from(normalizePaidMonths(paidMonths)),
  ]);
  return buildMonthlyPaymentStatus({
    months: rows.map((row) => row.monthKey),
    paidMonths: Array.from(nextPaid),
    evaluationDate,
    config,
    lateFinePaid,
  });
}

/**
 * Converts the shared monthly schedule into the ledger's late-fine section so
 * the profile ledger, the fee-entry "Due" pills and the dashboard all read the
 * same late fine, to the exact rupee.
 */
export function lateFineLedgerSection(
  rows: MonthlyStatusRow[],
  kpis: MonthlyKPIs,
  waivedTotal: number = 0,
) {
  const waived = Math.max(0, roundMoney(finiteNumber(waivedTotal, 0)));
  const months = rows
    .filter((row) => row.lateFine > 0 || row.lateFinePaid > 0)
    .map((row) => ({
      monthKey: row.monthKey,
      label: row.monthLabel,
      amount: roundMoney(row.lateFine),
      waived: 0,
      paid: roundMoney(row.lateFinePaid),
      due: roundMoney(row.lateFineDue),
      status:
        row.lateFineDue > 0
          ? ("Unpaid" as const)
          : row.lateFinePaid > 0
            ? ("Paid" as const)
            : ("Waived" as const),
      isCurrentMonth: false,
    }));
  return {
    months,
    totalAssessed: roundMoney(kpis.totalLateFineAccrued),
    totalWaived: waived,
    totalPaid: roundMoney(kpis.totalLateFinePaid),
    totalDue: Math.max(0, roundMoney(kpis.totalLateFineDue - waived)),
  };
}

export function serializeMonthlyStatus(rows: MonthlyStatusRow[], kpis: MonthlyKPIs) {
  return { rows, kpis };
}
