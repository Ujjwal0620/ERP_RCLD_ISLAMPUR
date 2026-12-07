import { connectToDatabase } from "@/lib/db";
import { endOfIstDayExclusive, istDateKey, startOfIstDay } from "@/lib/ist-date";
import {
  buildPaymentListRow,
  paymentOthersText,
  type PaymentListRow,
} from "@/lib/export/payment-list-export";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";

/**
 * Shared, strictly read-only source of truth for the dashboard day-wise /
 * date-range report and its Excel export. Both the JSON route and the export
 * route call this module, so the on-screen tables and the downloaded workbook
 * can never drift apart.
 *
 * Time boundaries are always IST (`Asia/Kolkata`) midnights converted to UTC
 * `Date` objects. A record saved at 01:00 IST therefore stays on the correct
 * calendar day instead of falling back to the previous UTC date.
 */

export type DailyReportMode = "day" | "range";

export type DailyReportSearch = {
  mode?: string | null;
  date?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  course?: string | null;
  paymentMode?: string | null;
  search?: string | null;
};

export type ResolvedRange = {
  mode: DailyReportMode;
  from: string;
  to: string;
  start: Date;
  end: Date;
  totalDays: number;
};

export class ReportValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReportValidationError";
  }
}

export type AdmissionReportRow = {
  id: string;
  slNo: number;
  dateKey: string;
  stCode: string;
  name: string;
  sex: string;
  father: string;
  phone: string;
  course: string;
  regNo: string;
};

export type PaymentReportRow = {
  id: string;
  slNo: number;
  dateKey: string;
  stCode: string;
  name: string;
  course: string;
  mrNo: string;
  paymentMode: string;
  transactionId: string;
  admissionFee: number;
  installmentFee: number;
  othersText: string;
  total: number;
  otherFees: Record<string, number>;
};

export type DayWiseRow = {
  date: string;
  admissionCount: number;
  paymentCount: number;
  totalCollected: number;
  lateFine: number;
  cashTotal: number;
  onlineUpiTotal: number;
  otherModeTotal: number;
};

export type ReportColumn = {
  key: string;
  label: string;
  numeric?: boolean;
};

export type PaymentModeBucket = {
  mode: string;
  count: number;
  amount: number;
};

export type DailyReport = {
  meta: {
    mode: DailyReportMode;
    startDateIST: string;
    endDateIST: string;
    totalDays: number;
    courses: string[];
    generatedAt: string;
  };
  summary: {
    totalAdmissions: number;
    totalAdmissionFeesCollected: number;
    totalPaymentTransactions: number;
    totalCollectionAmount: number;
    totalLateFineCollected: number;
    paymentModeBreakdown: PaymentModeBucket[];
  };
  filters: {
    course: string;
    paymentMode: string;
    search: string;
  };
  dayWiseBreakdown: DayWiseRow[];
  dayWiseGrandTotal: Omit<DayWiseRow, "date">;
  admissions: {
    columns: ReportColumn[];
    rows: AdmissionReportRow[];
    totals: { label: string; count: number };
  };
  payments: {
    columns: ReportColumn[];
    rows: PaymentReportRow[];
    totals: {
      label: string;
      count: number;
      admissionFee: number;
      installmentFee: number;
      otherFees: number;
      total: number;
      lateFine: number;
    };
  };
};

/** Exact ordered columns from the existing admissions Excel sheet. */
export const ADMISSION_COLUMNS: ReportColumn[] = [
  { key: "slNo", label: "Sl No", numeric: true },
  { key: "stCode", label: "St_Code" },
  { key: "name", label: "St_Name" },
  { key: "sex", label: "Sex" },
  { key: "father", label: "Father" },
  { key: "phone", label: "Ph No." },
  { key: "course", label: "Course" },
  { key: "regNo", label: "Reg_No" },
];

/** Exact ordered columns from the existing "STUDENT PAYMENT LIST" sheet. */
export const PAYMENT_COLUMNS: ReportColumn[] = [
  { key: "slNo", label: "Sl No", numeric: true },
  { key: "stCode", label: "St_Code" },
  { key: "name", label: "Student Name" },
  { key: "course", label: "Course" },
  { key: "mrNo", label: "MR No." },
  { key: "dateKey", label: "Date of Payment" },
  { key: "paymentMode", label: "Mode of payment" },
  { key: "admissionFee", label: "Admission Fees", numeric: true },
  { key: "installmentFee", label: "Installment", numeric: true },
  { key: "othersText", label: "Others" },
  { key: "total", label: "Total", numeric: true },
];

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 400;

function isDateKey(value: unknown): value is string {
  return typeof value === "string" && DATE_KEY.test(value);
}

function assertDateKey(value: string, label: string): string {
  if (!isDateKey(value)) {
    throw new ReportValidationError(`Invalid ${label}. Use YYYY-MM-DD.`);
  }
  const [year, month, day] = value.split("-").map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new ReportValidationError(`Invalid ${label}. Use a real calendar date.`);
  }
  return value;
}

function addDays(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * 86400000)
    .toISOString()
    .slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00.000Z`);
  const end = Date.parse(`${to}T00:00:00.000Z`);
  return Math.round((end - start) / 86400000) + 1;
}

/** Resolves a validated IST day or inclusive date range. */
export function resolveReportRange(search: DailyReportSearch): ResolvedRange {
  const mode: DailyReportMode = String(search.mode ?? "day").trim() === "range" ? "range" : "day";
  const today = istDateKey(new Date());

  let from: string;
  let to: string;
  if (mode === "range") {
    if (!search.startDate && !search.endDate) {
      from = today;
      to = today;
    } else {
      if (!search.startDate) throw new ReportValidationError("startDate is required for range mode.");
      if (!search.endDate) throw new ReportValidationError("endDate is required for range mode.");
      from = assertDateKey(String(search.startDate).trim(), "startDate");
      to = assertDateKey(String(search.endDate).trim(), "endDate");
      if (from > to) {
        throw new ReportValidationError("startDate must be on or before endDate.");
      }
    }
  } else {
    const raw = search.date ? String(search.date).trim() : today;
    from = assertDateKey(raw, "date");
    to = from;
  }

  const totalDays = daysBetween(from, to);
  if (totalDays > MAX_RANGE_DAYS) {
    throw new ReportValidationError(`Date range is too large. Choose ${MAX_RANGE_DAYS} days or fewer.`);
  }

  const start = startOfIstDay(from);
  const end = endOfIstDayExclusive(to);
  if (!start || !end) {
    throw new ReportValidationError("Could not resolve the selected date range.");
  }
  return { mode, from, to, start, end, totalDays };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function text(value: unknown): string {
  return value === undefined || value === null ? "" : String(value).trim();
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function admissionDateKey(record: Record<string, unknown>): string {
  return istDateKey(record.admissionDate ?? record.dateOfAdmission);
}

/** Maps one student document into the exact admission export columns. */
export function mapAdmissionRow(
  student: Record<string, unknown>,
  index = 0,
): AdmissionReportRow {
  return {
    id: text(student._id) || `${text(student.stCode)}-${index}`,
    slNo: index + 1,
    dateKey: admissionDateKey(student),
    stCode: text(student.stCode),
    name: text(
      student.cleanName ||
        student.fullName ||
        student.studentName ||
        student.applicantName ||
        student.rawName,
    ),
    sex: text(student.sex || student.gender),
    father: text(student.fatherName || student.fatherOrHusbandName),
    phone: text(
      student.primaryPhone ||
        student.studentMobile ||
        student.mobileNumber ||
        student.phone ||
        (Array.isArray(student.phoneNumbers) ? student.phoneNumbers[0] : "") ||
        (Array.isArray(student.phones) ? student.phones[0] : ""),
    ),
    course: text(student.course || student.courseName || student.currentCourse),
    regNo: text(
      student.registrationNoHo ||
        student.registrationNoAec ||
        student.formNo ||
        student.formNumber ||
        student.enrollmentNo ||
        student.stCode,
    ),
  };
}

/** Maps one fee payment into the exact payment list columns. */
export function mapPaymentRow(
  payment: Record<string, unknown>,
  index = 0,
  fallback?: { name?: string; course?: string },
): PaymentReportRow {
  const listRow: PaymentListRow = buildPaymentListRow(payment, {
    nameFallback: fallback?.name,
    courseFallback: fallback?.course,
  });
  return {
    id: text(payment._id) || `${listRow.stCode}-${listRow.mrNo}-${index}`,
    slNo: index + 1,
    dateKey: listRow.paymentDateKey,
    stCode: listRow.stCode,
    name: listRow.name,
    course: listRow.course,
    mrNo: listRow.mrNo,
    paymentMode: listRow.paymentMode,
    transactionId: listRow.transactionId ?? "",
    admissionFee: listRow.admissionFee,
    installmentFee: listRow.installmentFee,
    othersText: paymentOthersText(listRow),
    total: listRow.total,
    otherFees: listRow.otherFees,
  };
}

function enumerateDates(from: string, to: string): string[] {
  const dates: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

function buildDayWise(
  from: string,
  to: string,
  admissions: AdmissionReportRow[],
  payments: PaymentReportRow[],
): DayWiseRow[] {
  const map = new Map<string, DayWiseRow>();
  for (const date of enumerateDates(from, to)) {
    map.set(date, {
      date,
      admissionCount: 0,
      paymentCount: 0,
      totalCollected: 0,
      lateFine: 0,
      cashTotal: 0,
      onlineUpiTotal: 0,
      otherModeTotal: 0,
    });
  }

  for (const row of admissions) {
    const bucket = map.get(row.dateKey);
    if (bucket) bucket.admissionCount += 1;
  }

  for (const row of payments) {
    const bucket = map.get(row.dateKey);
    if (!bucket) continue;
    bucket.paymentCount += 1;
    bucket.totalCollected = round2(bucket.totalCollected + row.total);
    bucket.lateFine = round2(bucket.lateFine + Number(row.otherFees.lateFine ?? 0));
    if (row.paymentMode === "CASH") {
      bucket.cashTotal = round2(bucket.cashTotal + row.total);
    } else if (row.paymentMode === "ONLINE") {
      bucket.onlineUpiTotal = round2(bucket.onlineUpiTotal + row.total);
    } else {
      bucket.otherModeTotal = round2(bucket.otherModeTotal + row.total);
    }
  }

  return [...map.values()];
}

/**
 * Loads the full report. Read-only: only `find` / `distinct` queries run.
 */
export async function loadDailyReport(search: DailyReportSearch): Promise<DailyReport> {
  const range = resolveReportRange(search);
  await connectToDatabase();

  const course = text(search.course);
  const modeFilter = text(search.paymentMode).toUpperCase();
  const query = text(search.search);

  const admissionClauses: Record<string, unknown>[] = [
    { status: { $ne: "ARCHIVED" }, archived: { $ne: true } },
    {
      $or: [
        { admissionDate: { $gte: range.start, $lt: range.end } },
        { dateOfAdmission: { $gte: range.start, $lt: range.end } },
      ],
    },
  ];
  const paymentClauses: Record<string, unknown>[] = [
    { paymentDate: { $gte: range.start, $lt: range.end } },
  ];

  if (course) {
    const exact = { $regex: `^${escapeRegex(course)}$`, $options: "i" };
    admissionClauses.push({ course: exact });
    paymentClauses.push({ course: exact });
  }

  if (query) {
    const regex = { $regex: escapeRegex(query), $options: "i" };
    admissionClauses.push({
      $or: [
        { stCode: regex },
        { cleanName: regex },
        { fullName: regex },
        { studentName: regex },
        { primaryPhone: regex },
        { studentMobile: regex },
        { mobileNumber: regex },
        { formNo: regex },
        { registrationNoHo: regex },
      ],
    });
    const paymentSearch: Record<string, unknown>[] = [
      { stCode: regex },
      { studentNameClean: regex },
      { rawStudentName: regex },
      { mrNo: regex },
      { transactionId: regex },
      { referenceNumber: regex },
    ];
    // Payment rows do not store the mobile number, so resolve matching student
    // codes first and search payments by those codes.
    if (/\d{3,}/.test(query)) {
      const codes = await Student.distinct("stCode", {
        status: { $ne: "ARCHIVED" },
        archived: { $ne: true },
        $or: [{ primaryPhone: regex }, { studentMobile: regex }, { mobileNumber: regex }],
      });
      const validCodes = codes.map((code) => text(code)).filter(Boolean);
      if (validCodes.length) paymentSearch.push({ stCode: { $in: validCodes } });
    }
    paymentClauses.push({ $or: paymentSearch });
  }

  const [students, payments, courses] = await Promise.all([
    Student.find({ $and: admissionClauses })
      .sort({ admissionDate: 1, dateOfAdmission: 1, stCode: 1 })
      .limit(20000)
      .select(
        "_id stCode cleanName fullName studentName applicantName rawName sex gender fatherName fatherOrHusbandName primaryPhone studentMobile mobileNumber phone phoneNumbers phones course courseName currentCourse formNo formNumber registrationNoHo registrationNoAec enrollmentNo admissionDate dateOfAdmission",
      )
      .lean(),
    FeePayment.find({ $and: paymentClauses })
      .sort({ paymentDate: 1, normalizedMrNo: 1, mrNo: 1 })
      .limit(20000)
      .select(
        "_id stCode studentNameClean rawStudentName course amountPaid amtPaid totalAmount admissionFee installmentFee mainFeeTotal otherFees otherFeesTotal breakup items installmentMonth paymentDate paymentDateKey mrNo paymentMode paymentMethod transactionId utrNumber txnId utr referenceNumber note feeBucket",
      )
      .lean(),
    Student.distinct("course", {
      status: { $ne: "ARCHIVED" },
      archived: { $ne: true },
      course: { $ne: "" },
    }),
  ]);

  const admissionRows = students.map((student, index) =>
    mapAdmissionRow(student as unknown as Record<string, unknown>, index),
  );

  // Backfill missing denormalised payment names/courses from the student
  // record, exactly like the existing export does.
  const missingCodes = payments
    .filter(
      (payment) =>
        !text(payment.studentNameClean || payment.rawStudentName) || !text(payment.course),
    )
    .map((payment) => text(payment.stCode))
    .filter(Boolean);

  const profiles = missingCodes.length
    ? await Student.find({
        $or: [{ stCode: { $in: missingCodes } }, { currentStCode: { $in: missingCodes } }],
      })
        .select("stCode currentStCode cleanName fullName studentName applicantName rawName course courseName currentCourse")
        .lean()
    : [];
  const profileByCode = new Map<string, { name: string; course: string }>();
  for (const profile of profiles) {
    const value = {
      name: text(
        profile.cleanName ||
          profile.fullName ||
          profile.studentName ||
          profile.applicantName ||
          profile.rawName,
      ),
      course: text(profile.course || profile.courseName || profile.currentCourse),
    };
    for (const code of [profile.stCode, profile.currentStCode]) {
      const key = text(code);
      if (key && !profileByCode.has(key)) profileByCode.set(key, value);
    }
  }

  let paymentRows = payments.map((payment, index) => {
    const record = payment as unknown as Record<string, unknown>;
    return mapPaymentRow(record, index, profileByCode.get(text(payment.stCode)));
  });

  // Mode is normalised (CASH / ONLINE) by the shared mapper, so the filter has
  // to run after mapping to match exactly what the sheet prints.
  if (modeFilter === "CASH" || modeFilter === "ONLINE") {
    paymentRows = paymentRows.filter((row) => row.paymentMode === modeFilter);
  }
  paymentRows = paymentRows.map((row, index) => ({ ...row, slNo: index + 1 }));

  const dayWiseBreakdown = buildDayWise(range.from, range.to, admissionRows, paymentRows);

  const modeMap = new Map<string, PaymentModeBucket>();
  let totalCollectionAmount = 0;
  let totalAdmissionFeesCollected = 0;
  let totalLateFineCollected = 0;
  let paymentOtherTotal = 0;

  for (const row of paymentRows) {
    totalCollectionAmount = round2(totalCollectionAmount + row.total);
    totalAdmissionFeesCollected = round2(totalAdmissionFeesCollected + row.admissionFee);
    totalLateFineCollected = round2(
      totalLateFineCollected + Number(row.otherFees.lateFine ?? 0),
    );
    paymentOtherTotal = round2(
      paymentOtherTotal +
        Object.values(row.otherFees).reduce((sum, amount) => sum + Number(amount ?? 0), 0),
    );
    const key = row.paymentMode || "UNKNOWN";
    const bucket = modeMap.get(key) ?? { mode: key, count: 0, amount: 0 };
    bucket.count += 1;
    bucket.amount = round2(bucket.amount + row.total);
    modeMap.set(key, bucket);
  }

  const dayWiseGrandTotal = dayWiseBreakdown.reduce<Omit<DayWiseRow, "date">>(
    (acc, row) => ({
      admissionCount: acc.admissionCount + row.admissionCount,
      paymentCount: acc.paymentCount + row.paymentCount,
      totalCollected: round2(acc.totalCollected + row.totalCollected),
      lateFine: round2(acc.lateFine + row.lateFine),
      cashTotal: round2(acc.cashTotal + row.cashTotal),
      onlineUpiTotal: round2(acc.onlineUpiTotal + row.onlineUpiTotal),
      otherModeTotal: round2(acc.otherModeTotal + row.otherModeTotal),
    }),
    {
      admissionCount: 0,
      paymentCount: 0,
      totalCollected: 0,
      lateFine: 0,
      cashTotal: 0,
      onlineUpiTotal: 0,
      otherModeTotal: 0,
    },
  );

  const paymentTotals = {
    label: "TOTAL",
    count: paymentRows.length,
    admissionFee: round2(
      paymentRows.reduce((sum, row) => sum + row.admissionFee, 0),
    ),
    installmentFee: round2(
      paymentRows.reduce((sum, row) => sum + row.installmentFee, 0),
    ),
    otherFees: paymentOtherTotal,
    total: totalCollectionAmount,
    lateFine: totalLateFineCollected,
  };

  return {
    meta: {
      mode: range.mode,
      startDateIST: range.from,
      endDateIST: range.to,
      totalDays: range.totalDays,
      courses: courses.map((value) => text(value)).filter(Boolean).sort((a, b) => a.localeCompare(b)),
      generatedAt: new Date().toISOString(),
    },
    summary: {
      totalAdmissions: admissionRows.length,
      totalAdmissionFeesCollected,
      totalPaymentTransactions: paymentRows.length,
      totalCollectionAmount,
      totalLateFineCollected,
      paymentModeBreakdown: [...modeMap.values()].sort((a, b) => b.amount - a.amount),
    },
    filters: { course, paymentMode: modeFilter, search: query },
    dayWiseBreakdown,
    dayWiseGrandTotal,
    admissions: {
      columns: ADMISSION_COLUMNS,
      rows: admissionRows,
      totals: { label: "TOTAL", count: admissionRows.length },
    },
    payments: {
      columns: PAYMENT_COLUMNS,
      rows: paymentRows,
      totals: paymentTotals,
    },
  };
}

export function reportFileName(range: { from: string; to: string }): string {
  return range.from === range.to
    ? `RCLD_Report_${range.from}.xlsx`
    : `RCLD_Report_${range.from}_to_${range.to}.xlsx`;
}
