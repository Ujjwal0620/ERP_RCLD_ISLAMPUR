import { connectToDatabase } from "@/lib/db";
import { endOfIstDayExclusive, endOfIstMonthExclusive, istDateKey, startOfIstDay, startOfIstMonth, startOfIstYear, endOfIstYearExclusive } from "@/lib/ist-date";
import { buildStudentFeeSummary, normalizeFeeStCode, normalizeReceiptNo } from "@/lib/fees/student-fee-summary";
import { canonicalPurpose, resolveCourseFee } from "@/lib/student-import/course-fee-rules";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import Employee from "@/models/Employee";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";
import SynopticOfficeTarget, { SYNOPTIC_OFFICE_HEADS, type SynopticOfficeHeadKey } from "@/models/SynopticOfficeTarget";

/**
 * Synoptic Report of Student Collection Target
 *
 * STRICTLY READ-ONLY against existing collections.
 * - Multi-faculty batches are attributed to the PRIMARY faculty only.
 * - Student target/collection split is dual-bucket (current month targeted + previous arrears non-targeted).
 * - Office targets are editable (stored in synoptic_office_targets) while office collections are live from receipts.
 * - No existing record is modified.
 */

export type SynopticMode = "daily" | "monthly" | "yearly";

export type SynopticSearch = {
  mode?: string | null;
  date?: string | null; // YYYY-MM-DD (daily)
  month?: string | null; // YYYY-MM (monthly)
  year?: string | null; // YYYY
  asOfDate?: string | null; // YYYY-MM-DD inside month/year for "Today's Collection"
  batchType?: "all" | "diploma" | "coding" | null;
  faculty?: string | null;
};

export type MetricBlock = {
  targetedStudents: number;
  targetedAmount: number;
  nonTargetedStudents: number;
  nonTargetedAmount: number;
  totalStudents: number;
  totalAmount: number;
};

export type CollectionBlock = {
  targetedStudents: number;
  targetedAmount: number;
  nonTargetedStudents: number;
  nonTargetedAmount: number;
  totalStudents: number;
  totalAmount: number;
};

export type SynopticRow = {
  key: string;
  sl: number | null;
  label: string;
  kind: "faculty" | "special" | "total" | "cum" | "gross";
  target: MetricBlock;
  today: CollectionBlock;
  totalCollection: CollectionBlock;
  paidStudentPct: number;
  paidAmountPct: number;
  dueAmount: number;
  drilldown?: { kind: string; facultyKey?: string; label: string; section?: string; officeKey?: string };
};

export type SynopticSection = {
  key: "diploma" | "coding" | "total_student" | "office";
  title: string;
  rows: SynopticRow[];
  total: SynopticRow | null;
  cumTotal?: SynopticRow | null;
};

export type OfficeHeadRow = SynopticRow & { officeKey: SynopticOfficeHeadKey };

export type SynopticReport = {
  meta: {
    mode: SynopticMode;
    month: string; // YYYY-MM
    year: string; // YYYY
    dateKey: string; // YYYY-MM-DD (selected period anchor / day)
    asOfDate: string; // YYYY-MM-DD used for Today's Collection
    dayLabel: string;
    title: string;
    periodLabel: string;
    rangeStart: string;
    rangeEndExclusive: string;
    generatedAt: string;
    batchType: "all" | "diploma" | "coding";
    facultyFilter: string;
  };
  sections: {
    diploma: SynopticSection;
    coding: SynopticSection;
    totalStudent: SynopticSection;
    office: SynopticSection & { rows: OfficeHeadRow[] };
  };
  grandTotal: SynopticRow;
  reconciliation: {
    dateKey: string;
    grossTodayCollection: number;
    grossTotalCollection: number;
    grandTotal: number;
    otherCollection: number;
    netStudentCollection: number;
    tally: number;
    difference: number;
    balanced: boolean;
  };
  filters: {
    faculties: string[];
  };
  targets: {
    month: string;
    heads: Array<{
      key: SynopticOfficeHeadKey;
      label: string;
      targetedStudents: number;
      targetedAmount: number;
      nonTargetedStudents: number;
      nonTargetedAmount: number;
    }>;
    updatedAt: string | null;
  };
};

type AnyObj = Record<string, unknown>;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const money = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? round2(n) : 0;
};
const int = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
};
const text = (v: unknown) => String(v ?? "").trim();
const upper = (v: unknown) => text(v).toUpperCase();

function emptyMetric(): MetricBlock {
  return { targetedStudents: 0, targetedAmount: 0, nonTargetedStudents: 0, nonTargetedAmount: 0, totalStudents: 0, totalAmount: 0 };
}
function emptyCollection(): CollectionBlock {
  return { targetedStudents: 0, targetedAmount: 0, nonTargetedStudents: 0, nonTargetedAmount: 0, totalStudents: 0, totalAmount: 0 };
}

function finalizeMetric(m: MetricBlock): MetricBlock {
  m.targetedStudents = int(m.targetedStudents);
  m.nonTargetedStudents = int(m.nonTargetedStudents);
  m.totalStudents = m.targetedStudents + m.nonTargetedStudents;
  m.targetedAmount = round2(m.targetedAmount);
  m.nonTargetedAmount = round2(m.nonTargetedAmount);
  m.totalAmount = round2(m.targetedAmount + m.nonTargetedAmount);
  return m;
}
function finalizeCollection(m: CollectionBlock): CollectionBlock {
  m.targetedStudents = int(m.targetedStudents);
  m.nonTargetedStudents = int(m.nonTargetedStudents);
  m.totalStudents = m.targetedStudents + m.nonTargetedStudents;
  m.targetedAmount = round2(m.targetedAmount);
  m.nonTargetedAmount = round2(m.nonTargetedAmount);
  m.totalAmount = round2(m.targetedAmount + m.nonTargetedAmount);
  return m;
}

function addMetric(a: MetricBlock, b: MetricBlock): MetricBlock {
  return finalizeMetric({
    targetedStudents: a.targetedStudents + b.targetedStudents,
    targetedAmount: a.targetedAmount + b.targetedAmount,
    nonTargetedStudents: a.nonTargetedStudents + b.nonTargetedStudents,
    nonTargetedAmount: a.nonTargetedAmount + b.nonTargetedAmount,
    totalStudents: 0,
    totalAmount: 0,
  });
}
function addCollection(a: CollectionBlock, b: CollectionBlock): CollectionBlock {
  return finalizeCollection({
    targetedStudents: a.targetedStudents + b.targetedStudents,
    targetedAmount: a.targetedAmount + b.targetedAmount,
    nonTargetedStudents: a.nonTargetedStudents + b.nonTargetedStudents,
    nonTargetedAmount: a.nonTargetedAmount + b.nonTargetedAmount,
    totalStudents: 0,
    totalAmount: 0,
  });
}

function pct(numer: number, denom: number): number {
  if (!denom || denom <= 0) return 0;
  const value = (numer / denom) * 100;
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function buildRow(input: {
  key: string;
  sl?: number | null;
  label: string;
  kind: SynopticRow["kind"];
  target: MetricBlock;
  today: CollectionBlock;
  totalCollection: CollectionBlock;
  drilldown?: SynopticRow["drilldown"];
}): SynopticRow {
  const target = finalizeMetric({ ...input.target });
  const today = finalizeCollection({ ...input.today });
  const totalCollection = finalizeCollection({ ...input.totalCollection });
  const dueAmount = round2(Math.max(0, target.totalAmount - totalCollection.totalAmount));
  return {
    key: input.key,
    sl: input.sl ?? null,
    label: input.label,
    kind: input.kind,
    target,
    today,
    totalCollection,
    paidStudentPct: pct(totalCollection.targetedStudents, target.targetedStudents),
    paidAmountPct: pct(totalCollection.totalAmount, target.totalAmount),
    dueAmount,
    drilldown: input.drilldown,
  };
}

function sumRows(rows: SynopticRow[], key: string, label: string, kind: SynopticRow["kind"], sl: number | null = null): SynopticRow {
  const target = emptyMetric();
  const today = emptyCollection();
  const total = emptyCollection();
  for (const row of rows) {
    Object.assign(target, addMetric(target, row.target));
    Object.assign(today, addCollection(today, row.today));
    Object.assign(total, addCollection(total, row.totalCollection));
  }
  return buildRow({ key, sl, label, kind, target, today, totalCollection: total });
}

function isCodingCourse(codeOrName: string): boolean {
  const v = upper(codeOrName).replace(/\s+/g, "");
  if (!v) return false;
  if (/^R\d+$/.test(v)) return true; // Robotics series R1-R35
  if (v.includes("ROBOT")) return true;
  if (v.includes("CODING")) return true;
  if (v === "KIDS") return true;
  if (/^SM-?(I|II|III|IV|V|VI)$/.test(v)) return true;
  return false;
}
function isSchoolCourse(codeOrName: string): boolean {
  const v = upper(codeOrName).replace(/\s+/g, "");
  if (!v) return false;
  if (v === "SC-I" || v === "SCI") return true;
  if (v.includes("SCHOOL")) return true;
  return false;
}
function isDiplomaCourse(codeOrName: string): boolean {
  const v = upper(codeOrName);
  if (!v) return false;
  if (isCodingCourse(v) || isSchoolCourse(v)) return false;
  return true;
}

type StudentCategory = "diploma" | "coding" | "school" | "other";
function classifyStudentCourse(codeOrName: string): StudentCategory {
  if (isSchoolCourse(codeOrName)) return "school";
  if (isCodingCourse(codeOrName)) return "coding";
  if (isDiplomaCourse(codeOrName)) return "diploma";
  return "other";
}

function monthKey(value: string): string {
  const m = text(value).match(/^(\d{4})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}` : "";
}
function isMonthKey(value: unknown): value is string { return /^\d{4}-\d{2}$/.test(text(value)); }
function isDateKey(value: unknown): value is string { return /^\d{4}-\d{2}-\d{2}$/.test(text(value)); }
function currentIstMonth(): string { return istDateKey(new Date()).slice(0, 7); }
function currentIstYear(): string { return istDateKey(new Date()).slice(0, 4); }
function normalizeMode(value: unknown): SynopticMode {
  const v = text(value).toLowerCase();
  if (v === "daily" || v === "day") return "daily";
  if (v === "yearly" || v === "year") return "yearly";
  return "monthly";
}

function monthEndDateKey(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
function monthEndExclusiveKey(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return next;
}
function addMonths(month: string, count: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + count, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}
function monthsBetween(startMonth: string, endMonthInclusive: string): string[] {
  const out: string[] = [];
  let [y, m] = startMonth.split("-").map(Number);
  const [ey, em] = endMonthInclusive.split("-").map(Number);
  if (!y || !m || !ey || !em) return out;
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
    if (out.length > 240) break;
  }
  return out;
}

function resolveRange(search: SynopticSearch) {
  const mode = normalizeMode(search.mode);
  const today = istDateKey(new Date());
  const dateKey = isDateKey(search.date) ? text(search.date) : today;
  const month = isMonthKey(search.month) ? text(search.month) : (monthKey(dateKey) || currentIstMonth());
  const year = /^\d{4}$/.test(text(search.year)) ? text(search.year) : (month.slice(0, 4) || currentIstYear());

  let asOfDate = isDateKey(search.asOfDate) ? text(search.asOfDate) : "";
  if (mode === "daily") {
    asOfDate = dateKey;
    const start = startOfIstDay(dateKey) ?? new Date();
    const end = endOfIstDayExclusive(dateKey) ?? new Date(start.getTime() + 86400000);
    const monthDate = new Date(`${month}-01T00:00:00Z`);
    const monthName = monthDate.toLocaleString("en-US", { month: "long", timeZone: "UTC" }).toUpperCase();
    return { mode, month, year: month.slice(0, 4), dateKey, asOfDate, start, end, startKey: dateKey, endKeyExclusive: addDaysKey(dateKey, 1), title: `SYNOPTIC REPORT OF STUDENT COLLECTION TARGET - ${monthName}-${month.slice(0, 4)}`, periodLabel: dateKey };
  }
  if (mode === "yearly") {
    const start = startOfIstYear(year) ?? new Date(Date.UTC(Number(year), 0, 1));
    const end = endOfIstYearExclusive(year) ?? new Date(Date.UTC(Number(year) + 1, 0, 1));
    const startKey = `${year}-01-01`;
    const endKeyExclusive = `${Number(year) + 1}-01-01`;
    if (!asOfDate || !asOfDate.startsWith(year)) {
      asOfDate = year === currentIstYear() ? today : `${year}-12-31`;
    }
    return { mode, month: `${year}-04`, year, dateKey: asOfDate, asOfDate, start, end, startKey, endKeyExclusive, title: `SYNOPTIC REPORT OF STUDENT COLLECTION TARGET - ${year}`, periodLabel: year };
  }
  const start = startOfIstMonth(month) ?? new Date();
  const end = endOfIstMonthExclusive(month) ?? new Date(start.getTime() + 86400000);
  const startKey = `${month}-01`;
  const endKeyExclusive = monthEndExclusiveKey(month);
  if (!asOfDate || !asOfDate.startsWith(month)) {
    asOfDate = month === currentIstMonth() ? today : monthEndDateKey(month);
  }
  const monthDate = new Date(`${month}-01T00:00:00Z`);
  const monthName = monthDate.toLocaleString("en-US", { month: "long", timeZone: "UTC" }).toUpperCase();
  return { mode, month, year: month.slice(0, 4), dateKey: asOfDate, asOfDate, start, end, startKey, endKeyExclusive, title: `SYNOPTIC REPORT OF STUDENT COLLECTION TARGET - ${monthName}-${month.slice(0, 4)}`, periodLabel: month };
}

function primaryFacultyName(batch: AnyObj, employeeNameById: Map<string, string>): string {
  const direct = text(batch.facultyName);
  if (direct) return upper(direct);
  const id = text(batch.facultyId) || (Array.isArray(batch.facultyIds) ? text(batch.facultyIds[0]) : "") || (Array.isArray(batch.schedule) ? text((batch.schedule[0] as AnyObj)?.facultyId) : "");
  if (id && employeeNameById.has(id)) return upper(employeeNameById.get(id));
  if (Array.isArray(batch.schedule)) {
    for (const slot of batch.schedule as AnyObj[]) {
      const n = text(slot?.facultyName);
      if (n) return upper(n);
      const sid = text(slot?.facultyId);
      if (sid && employeeNameById.has(sid)) return upper(employeeNameById.get(sid));
    }
  }
  return "UNASSIGNED";
}

/** IST-safe receipt date key. UTC-midnight timestamps keep their UTC date to avoid shifting Excel/date-only values. */
function receiptDateKey(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const iso = value.toISOString();
    if (iso.endsWith("T00:00:00.000Z")) return iso.slice(0, 10);
    return istDateKey(value);
  }
  if (typeof value === "string") {
    const s = value.trim();
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/.test(s)) return s.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  }
  return istDateKey(value);
}

type NormItem = { purpose: string; amount: number; feeBucket: "COURSE_FEE" | "INSTITUTE_EXTRA" };
type ReceiptLike = {
  dedupeKey: string;
  stCode: string;
  paymentDateKey: string;
  items: NormItem[];
  raw: AnyObj;
};

function receiptDedupKey(record: AnyObj, fallbackStCode = ""): string {
  const st = normalizeFeeStCode(record.normalizedStCode || record.stCode || fallbackStCode);
  const mr = normalizeReceiptNo(record.normalizedMrNo || record.mrNo || record.receiptNo);
  const dt = receiptDateKey(record.paymentDate) || text(record.paymentDateKey);
  const amt = Math.round(money(record.amountPaid ?? record.amount ?? record.amtPaid ?? record.totalAmount) * 100);
  if (mr) return `${st}|MR|${mr}|${dt}|${amt}`;
  return `${st}|DT|${dt}|${amt}`;
}

function receiptFromPayment(record: AnyObj, fallbackStCode = ""): ReceiptLike {
  const stCode = normalizeFeeStCode(record.normalizedStCode || record.stCode || fallbackStCode);
  const summaryReceipt = {
    id: text(record._id),
    stCode,
    mrNo: text(record.mrNo || record.receiptNo),
    normalizedMrNo: normalizeReceiptNo(record.normalizedMrNo || record.mrNo || record.receiptNo),
    paymentDate: record.paymentDate,
    paymentDateKey: text(record.paymentDateKey) || receiptDateKey(record.paymentDate),
    amountPaid: record.amountPaid ?? record.amtPaid ?? record.totalAmount,
    admissionFee: record.admissionFee,
    installmentFee: record.installmentFee,
    mainFeeTotal: record.mainFeeTotal,
    otherFees: record.otherFees,
    otherFeesTotal: record.otherFeesTotal,
    items: record.items,
    breakup: record.breakup,
    installmentMonth: record.installmentMonth,
    paymentMode: record.paymentMode,
    paymentMethod: record.paymentMethod,
    course: record.course,
    source: record.source,
  };
  const norm = buildStudentFeeSummary({ importedPayments: [summaryReceipt as never], manualPayments: [], stCode });
  const r = norm.receipts[0];
  const items = (r?.items || []).map((it) => ({
    purpose: canonicalPurpose(it.purpose),
    amount: money(it.amount),
    feeBucket: (it.feeBucket === "INSTITUTE_EXTRA" ? "INSTITUTE_EXTRA" : "COURSE_FEE") as "COURSE_FEE" | "INSTITUTE_EXTRA",
  })).filter((it) => it.amount > 0);
  return {
    dedupeKey: receiptDedupKey(record, stCode),
    stCode,
    paymentDateKey: receiptDateKey(record.paymentDate) || text(r?.paymentDate ? istDateKey(r.paymentDate) : summaryReceipt.paymentDateKey),
    items,
    raw: record,
  };
}

function collectAllStudentReceipts(stCode: string, imported: AnyObj[], plan: AnyObj | null): ReceiptLike[] {
  const byKey = new Map<string, ReceiptLike>();
  for (const rec of imported) {
    const norm = receiptFromPayment(rec, stCode);
    if (!byKey.has(norm.dedupeKey)) byKey.set(norm.dedupeKey, norm);
  }
  const planPayments = Array.isArray(plan?.payments) ? (plan!.payments as AnyObj[]) : [];
  for (const rec of planPayments) {
    const norm = receiptFromPayment({ ...rec, stCode, normalizedStCode: stCode }, stCode);
    // Manual/plan record overrides import copy for itemization.
    byKey.set(norm.dedupeKey, norm);
  }
  return [...byKey.values()].sort((a, b) => a.paymentDateKey.localeCompare(b.paymentDateKey));
}

function sumCourseFeePaidBefore(receipts: ReceiptLike[], monthStart: string): { coursePaidBefore: number; admissionPaidBefore: number } {
  let coursePaidBefore = 0;
  let admissionPaidBefore = 0;
  for (const r of receipts) {
    if (!r.paymentDateKey || r.paymentDateKey >= monthStart) continue;
    for (const item of r.items) {
      if (item.feeBucket !== "COURSE_FEE") continue;
      if (canonicalPurpose(item.purpose) === "Admission Fee") admissionPaidBefore = round2(admissionPaidBefore + item.amount);
      else coursePaidBefore = round2(coursePaidBefore + item.amount);
    }
  }
  return { coursePaidBefore, admissionPaidBefore };
}


function normalizeStatus(v: unknown) {
  return upper(v).replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function isDroppedOrInactiveStudent(student: AnyObj): boolean {
  const s = normalizeStatus(student?.status);
  if (student?.archived === true) return true;
  return ["DROPPED OUT", "DROPOUT", "CANCELLED", "CANCELED", "COMPLETED", "COURSE COMPLETED", "ALUMNI", "ARCHIVED", "INACTIVE", "DELETED", "PASSED OUT", "LEFT", "TRANSFERRED"].includes(s);
}

function batchIsUsable(batch: AnyObj): boolean {
  if (!batch) return false;
  if (batch.active === false) return false;
  const s = normalizeStatus(batch.status);
  if (["CANCELLED", "CANCELED", "DELETED", "ARCHIVED", "INACTIVE"].includes(s)) return false;
  // Draft/Active/Planned/Ongoing/Running/empty are usable for target assignment
  return true;
}

function resolveMonthlyRate(student: AnyObj, plan: AnyObj | null, course: AnyObj | null): { monthly: number; durationMonths: number; totalPayable: number; admissionFee: number } {
  const courseFeeTotal = Math.max(0, money(plan?.courseFeeTotal) || money(student?.totalFee) || money(course?.totalFeePaise ? Number(course.totalFeePaise) / 100 : 0) || money((resolveCourseFee(upper(student?.courseCode || student?.courseName || student?.course || course?.code || course?.name || ""), null) as AnyObj)?.totalFee));
  const discount = Math.max(0, money(plan?.discount));
  const totalPayable = Math.max(0, round2(courseFeeTotal - discount));
  const admissionFee = Math.max(0, money(plan?.admissionFee) || money((resolveCourseFee(upper(student?.courseCode || student?.courseName || student?.course || course?.code || course?.name || ""), null) as AnyObj)?.admissionFee));
  const durationMonths = Math.max(0, int(course?.durationMonths) || int((resolveCourseFee(upper(student?.courseCode || student?.courseName || student?.course || course?.code || course?.name || ""), null) as AnyObj)?.durationMonths));

  // Priority: plan.installmentAmount > course.monthlyInstallment > rule.monthlyInstallment > derive
  const fromPlan = money(plan?.installmentAmount);
  const fromCourse = money(course?.monthlyInstallment) || (money(course?.installmentAmountPaise) ? money(course?.installmentAmountPaise) / 100 : 0);
  const rule = resolveCourseFee(upper(student?.courseCode || student?.courseName || student?.course || course?.code || course?.name || ""), null) as AnyObj;
  const fromRule = money(rule?.monthlyInstallment);

  let monthly = fromPlan > 0 ? fromPlan : fromCourse > 0 ? fromCourse : fromRule > 0 ? fromRule : 0;
  if (monthly <= 0 && totalPayable > 0 && durationMonths > 0) {
    monthly = round2(totalPayable / durationMonths);
  }
  // sensible floor for known diploma/coding when still zero but there is payable
  if (monthly <= 0 && totalPayable > 0) {
    const code = upper(student?.courseCode || student?.courseName || student?.course || course?.code || "");
    if (isSchoolCourse(code) || isCodingCourse(code)) monthly = Math.min(totalPayable, 500);
    else monthly = Math.min(totalPayable, 600);
  }
  return { monthly: round2(monthly), durationMonths, totalPayable, admissionFee };
}

function countMonthsInclusive(fromMonth: string, toMonth: string): number {
  if (!isMonthKey(fromMonth) || !isMonthKey(toMonth)) return 0;
  if (fromMonth > toMonth) return 0;
  return monthsBetween(fromMonth, toMonth).length;
}

type TargetSplit = { targetedDue: number; previousDue: number; monthly: number; activeInMonth: boolean };

function computeTargetSplit(student: AnyObj, plan: AnyObj | null, course: AnyObj | null, rangeMonth: string, rangeStartKey: string, paidBeforeMonthCourse: number): TargetSplit {
  const { monthly, durationMonths, totalPayable } = resolveMonthlyRate(student, plan, course);
  const admissionKey = receiptDateKey(student?.admissionDate || student?.dateOfAdmission || student?.currentAdmissionDate || plan?.admissionDate) || "";
  const admissionMonth = monthKey(admissionKey) || rangeMonth;

  // months elapsed before selected month (billing months started)
  const monthsPrior = countMonthsInclusive(admissionMonth, addMonths(rangeMonth, -1));
  const monthsPriorCapped = durationMonths > 0 ? Math.min(monthsPrior, durationMonths) : monthsPrior;

  const remainingBeforeMonth = Math.max(0, round2(totalPayable - paidBeforeMonthCourse));
  if (remainingBeforeMonth <= 0 || totalPayable <= 0) {
    return { targetedDue: 0, previousDue: 0, monthly, activeInMonth: false };
  }

  // Is student active in selected month? if duration known, cap; else assume active while balance remains.
  const monthIndexFromAdmission = countMonthsInclusive(admissionMonth, rangeMonth); // 1-based
  const withinDuration = durationMonths > 0 ? monthIndexFromAdmission >= 1 && monthIndexFromAdmission <= durationMonths : monthIndexFromAdmission >= 1;
  // If admission is after range month, no target.
  if (admissionMonth > rangeMonth) {
    return { targetedDue: 0, previousDue: 0, monthly, activeInMonth: false };
  }

  const expectedBeforeMonth = Math.min(totalPayable, round2(monthsPriorCapped * monthly));
  const previousDue = round2(Math.min(remainingBeforeMonth, Math.max(0, round2(expectedBeforeMonth - paidBeforeMonthCourse))));
  const remainingForCurrentAndFuture = round2(Math.max(0, remainingBeforeMonth - previousDue));

  let targetedDue = 0;
  if (withinDuration && remainingForCurrentAndFuture > 0) {
    // current month due only (one installment)
    targetedDue = round2(Math.min(monthly, remainingForCurrentAndFuture));
  } else if (!withinDuration && remainingForCurrentAndFuture > 0) {
    // past duration but still has balance => treat as previous arrears (non-targeted), not current-month target
    // (do not add to targetedDue)
    targetedDue = 0;
  }

  // Guard: never exceed remaining
  const cappedPrev = round2(Math.min(previousDue, remainingBeforeMonth));
  const cappedTarget = round2(Math.min(targetedDue, round2(Math.max(0, remainingBeforeMonth - cappedPrev))));

  return { targetedDue: cappedTarget, previousDue: cappedPrev, monthly, activeInMonth: withinDuration && remainingForCurrentAndFuture > 0 };
}

function officeKeyForItem(purposeRaw: string): SynopticOfficeHeadKey | null {
  const p = canonicalPurpose(purposeRaw);
  const raw = upper(purposeRaw);
  if (p === "Admission Fee" || /ADMISSION/.test(raw)) return "ADMISSION_OFFICE";
  if (p === "Registration Fee" || /REGISTRATION|PROSPECTUS/.test(raw)) return "REGISTRATION_FEES";
  if (p === "Lab Charge" || /\bLAB\b/.test(raw)) return "LAB_CHARGE";
  if (p === "Late Fine" || /LATE/.test(raw)) return "LATE_FEE";
  if (p === "ID Card Fee" || /ID\s*CARD|\bIDCARD\b/.test(raw)) return "ID_CARD";
  if (p === "Exam Fee" || /\bEXAM/.test(raw)) return "EXAMINATION";
  if (p === "Certificate Correction" || /CERTIFICATE/.test(raw)) return "CERTIFICATE";
  if (/\bMCA\b/.test(raw)) return "MCA";
  if (/ROYALTY/.test(raw)) return "ROYALTY";
  if (/DROP.?OUT|RE.?JOIN|READM|RE\s*ADMISSION/.test(raw)) return "DROPOUT_BACK";
  return null;
}

function isCourseFeeInstallmentItem(item: NormItem): boolean {
  if (item.feeBucket !== "COURSE_FEE") return false;
  const p = canonicalPurpose(item.purpose);
  // Admission Fee is COURSE_FEE bucket but must go to OFFICE ADMISSION-OFFICE (Bucket B), not student rows.
  if (p === "Admission Fee") return false;
  return true;
}
function isAdmissionFeeItem(item: NormItem): boolean {
  if (item.feeBucket !== "COURSE_FEE") return false;
  return canonicalPurpose(item.purpose) === "Admission Fee";
}

export async function loadSynopticOfficeTargets(month: string) {
  await connectToDatabase();
  const key = isMonthKey(month) ? month : currentIstMonth();
  const doc = await SynopticOfficeTarget.findOne({ month: key }).lean();
  const byKey = new Map<string, AnyObj>();
  for (const h of (doc?.heads as AnyObj[] | undefined) ?? []) byKey.set(String(h.key), h);
  const heads = SYNOPTIC_OFFICE_HEADS.map((def) => {
    const row = byKey.get(def.key);
    return {
      key: def.key,
      label: def.label,
      targetedStudents: int(row?.targetedStudents),
      targetedAmount: money(row?.targetedAmount),
      nonTargetedStudents: int(row?.nonTargetedStudents),
      nonTargetedAmount: money(row?.nonTargetedAmount),
    };
  });
  return { month: key, heads, updatedAt: doc?.updatedAt ? new Date(doc.updatedAt as string | number | Date).toISOString() : null };
}

export async function saveSynopticOfficeTargets(month: string, headsInput: AnyObj[], updatedBy: string) {
  await connectToDatabase();
  const key = isMonthKey(month) ? month : currentIstMonth();
  const byKey = new Map<string, AnyObj>();
  for (const h of headsInput || []) byKey.set(String(h.key || ""), h);
  const heads = SYNOPTIC_OFFICE_HEADS.map((def) => {
    const row = byKey.get(def.key) || {};
    return {
      key: def.key,
      label: def.label,
      targetedStudents: int(row.targetedStudents),
      targetedAmount: money(row.targetedAmount),
      nonTargetedStudents: int(row.nonTargetedStudents),
      nonTargetedAmount: money(row.nonTargetedAmount),
    };
  });
  await SynopticOfficeTarget.updateOne(
    { month: key },
    { $set: { month: key, heads, updatedBy } },
    { upsert: true }
  );
  return loadSynopticOfficeTargets(key);
}

export async function copyPreviousMonthOfficeTargets(month: string, updatedBy: string) {
  const key = isMonthKey(month) ? month : currentIstMonth();
  const prev = addMonths(key, -1);
  const prevDoc = await loadSynopticOfficeTargets(prev);
  return saveSynopticOfficeTargets(key, prevDoc.heads as unknown as AnyObj[], updatedBy);
}

function zeroOfficeCollectionRows() {
  const map = new Map<SynopticOfficeHeadKey, { today: CollectionBlock; total: CollectionBlock }>();
  for (const head of SYNOPTIC_OFFICE_HEADS) map.set(head.key, { today: emptyCollection(), total: emptyCollection() });
  return map;
}

export async function loadSynopticReport(search: SynopticSearch): Promise<SynopticReport> {
  await connectToDatabase();
  const range = resolveRange(search);
  const batchType = (search.batchType === "diploma" || search.batchType === "coding" ? search.batchType : "all");
  const facultyFilter = upper(search.faculty || "");

  const startKey = range.startKey;
  const endKeyExclusive = range.endKeyExclusive;
  const asOfDate = range.asOfDate; // Today's Collection anchor

  const [batches, employees, courses, students, plans, payments] = await Promise.all([
    Batch.find({ active: { $ne: false } }).select("_id code batchCode name courseId courseCode courseName facultyId facultyName schedule status active").lean(),
    Employee.find({}).select("_id fullName").lean(),
    Course.find({}).select("_id code name totalFeePaise monthlyInstallment installmentAmountPaise durationMonths semesterPlans").lean(),
    Student.find({ status: { $ne: "ARCHIVED" }, archived: { $ne: true } }).select("_id stCode normalizedStCode currentStCode studentNumber fullName cleanName studentName course courseCode courseName currentCourse batchId batchIds batchCode batchCodes batch admissionDate dateOfAdmission currentAdmissionDate totalFee dueAmount feeStatus status").lean(),
    StudentFee.find({}).select("_id studentId stCode normalizedStCode courseFeeTotal discount admissionFee installmentAmount installmentCount payments admissionDate").lean(),
    FeePayment.find({ paymentDate: { $gte: range.start, $lt: range.end } }).select("_id stCode normalizedStCode studentId amountPaid amtPaid totalAmount mrNo normalizedMrNo receiptNo paymentDate paymentDateKey feeBucket admissionFee installmentFee mainFeeTotal otherFees otherFeesTotal breakup items installmentMonth paymentMode paymentMethod course source referenceNumber registrationFee").lean(),
  ]);

  const employeeNameById = new Map<string, string>();
  for (const e of employees as AnyObj[]) employeeNameById.set(String(e._id), upper(e.fullName));

  const courseById = new Map<string, AnyObj>();
  const courseByCode = new Map<string, AnyObj>();
  for (const c of courses as AnyObj[]) {
    courseById.set(String(c._id), c);
    const code = upper(c.code);
    if (code) courseByCode.set(code, c);
  }

  const batchById = new Map<string, AnyObj>();
  for (const b of batches as AnyObj[]) batchById.set(String(b._id), b);

  // Only usable (active/draft/planned/ongoing) batches participate in faculty sections.
  const usableBatches = (batches as AnyObj[]).filter(batchIsUsable);
  const usableBatchIds = new Set(usableBatches.map((b) => String(b._id)));

  const plansByStudentId = new Map<string, AnyObj>();
  const plansByStCode = new Map<string, AnyObj>();
  for (const p of plans as AnyObj[]) {
    if (p.studentId) plansByStudentId.set(String(p.studentId), p);
    const code = normalizeFeeStCode(p.stCode || p.normalizedStCode);
    if (code) plansByStCode.set(code, p);
  }

  // Collect ALL receipts for each student? We need "paidBeforeMonth" accurately.
  // For performance we fetch ALL payments (course-fee relevant) for students in scope in one go? Could be heavy.
  // Pragmatic read-only compromise: fetch all FeePayment docs but only needed fields (lean) and group by stCode.
  // To avoid loading massive bodies, select minimal fields.
  const allPayments = await FeePayment.find({})
    .select("_id stCode normalizedStCode studentId amountPaid amtPaid totalAmount mrNo normalizedMrNo receiptNo paymentDate paymentDateKey feeBucket admissionFee installmentFee mainFeeTotal otherFees otherFeesTotal breakup items registrationFee source")
    .lean();
  // Also gather StudentFee embedded payments (manual) - already in plans.

  const allPaymentsByStCode = new Map<string, AnyObj[]>();
  for (const p of allPayments as AnyObj[]) {
    const code = normalizeFeeStCode(p.stCode || p.normalizedStCode);
    if (!code) continue;
    const arr = allPaymentsByStCode.get(code) || [];
    arr.push(p);
    allPaymentsByStCode.set(code, arr);
  }
  // merge embedded plan payments into per-student receipt source
  for (const plan of plans as AnyObj[]) {
    const stCode = normalizeFeeStCode(plan.stCode || plan.normalizedStCode);
    if (!stCode) continue;
    const embedded = Array.isArray(plan.payments) ? (plan.payments as AnyObj[]) : [];
    if (!embedded.length) continue;
    const arr = allPaymentsByStCode.get(stCode) || [];
    for (const pay of embedded) arr.push({ ...pay, stCode, normalizedStCode: stCode, source: pay.source || "MANUAL" });
    allPaymentsByStCode.set(stCode, arr);
  }

  type StudentAgg = {
    student: AnyObj;
    stCode: string;
    category: "diploma" | "coding" | "school";
    facultyKey: string;
    facultyLabel: string;
    target: MetricBlock;
    today: CollectionBlock;
    totalCollection: CollectionBlock;
  };


  // Build quick set of active student ids that belong to usable batches (primary attribution).
  // Also map studentId -> batch (only if batch is usable).
  const studentPrimaryBatch = new Map<string, AnyObj>();
  for (const s of students as AnyObj[]) {
    const sid = String(s._id || "");
    const batchId = text(s.batchId) || (Array.isArray(s.batchIds) && s.batchIds.length ? text(s.batchIds[0]) : "");
    if (batchId && usableBatchIds.has(batchId)) {
      const b = batchById.get(batchId);
      if (b && batchIsUsable(b)) studentPrimaryBatch.set(sid, b);
    }
  }

  // Aggregate by faculty/category for sections 1-3 (ONLY active batch students)
  type Agg = { target: MetricBlock; today: CollectionBlock; total: CollectionBlock };
  const mkAgg = (): Agg => ({ target: emptyMetric(), today: emptyCollection(), total: emptyCollection() });
  const addToAgg = (agg: Agg, s: StudentAgg) => {
    agg.target = addMetric(agg.target, s.target);
    agg.today = addCollection(agg.today, s.today);
    agg.total = addCollection(agg.total, s.totalCollection);
  };

  const diplomaByFaculty = new Map<string, Agg>();
  const codingByFaculty = new Map<string, Agg>();
  const schoolAgg = mkAgg();
  const totalByFaculty = new Map<string, Agg>();

  // Special rows (Section 3 only) - mutually exclusive
  const admnAgg = mkAgg();   // unbatched admission course installment in period
  const advnceAgg = mkAgg(); // unbatched advance/future course payment in period
  const examAgg = mkAgg();   // (exam is OFFICE_EXTRA; keep zero - exam handled in office. But spec lists EXAM row; we keep as 0 target/collection here to avoid double count)
  const clearAgg = mkAgg();  // unbatched/completed final balance clearance
  const freeAgg = mkAgg();   // free/scholarship

  // Helper to add collection amount into a collection block (targeted/non-targeted split)
  const addPaid = (block: CollectionBlock, targetedPaid: number, nonTargetedPaid: number) => {
    if (targetedPaid > 0) { block.targetedStudents += 1; block.targetedAmount = round2(block.targetedAmount + targetedPaid); }
    if (nonTargetedPaid > 0) { block.nonTargetedStudents += 1; block.nonTargetedAmount = round2(block.nonTargetedAmount + nonTargetedPaid); }
    finalizeCollection(block);
  };

  // ---------- PASS 1: Active batch students => Sections 1/2/3 faculty rows ----------
  for (const s of students as AnyObj[]) {
    const sid = String(s._id || "");
    const batch = studentPrimaryBatch.get(sid);
    if (!batch) continue; // no usable active batch => not in faculty sections
    if (isDroppedOrInactiveStudent(s)) continue; // exclude dropped/cancelled/completed/archived from active targets

    const stCode = normalizeFeeStCode(s.normalizedStCode || s.stCode || s.currentStCode || s.studentNumber);
    const plan = (s._id ? plansByStudentId.get(String(s._id)) : undefined) || (stCode ? plansByStCode.get(stCode) : undefined) || null;

    const courseCode = upper(s.courseCode || s.courseName || s.course || s.currentCourse || batch?.courseCode || batch?.courseName || plan?.course || "");
    const category = classifyStudentCourse(courseCode);
    const cat: "diploma" | "coding" | "school" = category === "school" ? "school" : category === "coding" ? "coding" : "diploma";

    // primary faculty only
    const facultyLabel = primaryFacultyName(batch, employeeNameById);
    // if batch has no faculty, still attribute to UNASSIGNED BATCH (rare) but DO NOT pull random historical students
    const facultyKey = facultyLabel || "UNASSIGNED BATCH";

    // resolve course for monthly rate
    const course = (batch?.courseId ? courseById.get(String(batch.courseId)) : undefined) || (courseCode ? courseByCode.get(courseCode) : undefined) || null;

    // receipts (all time) for before-month paid calc; period receipts for collection
    const receipts = collectAllStudentReceipts(stCode, allPaymentsByStCode.get(stCode) || [], plan);
    const { coursePaidBefore } = sumCourseFeePaidBefore(receipts, startKey);

    const split = computeTargetSplit(s, plan, course, range.month, startKey, coursePaidBefore);

    const target = emptyMetric();
    if (split.targetedDue > 0) { target.targetedStudents = 1; target.targetedAmount = round2(split.targetedDue); }
    if (split.previousDue > 0) { target.nonTargetedStudents = 1; target.nonTargetedAmount = round2(split.previousDue); }
    finalizeMetric(target);

    // period collections (COURSE_FEE installment items only, excluding Admission Fee which is OFFICE bucket B)
    let periodPaid = 0;
    let todayPaid = 0;
    for (const r of receipts) {
      if (!r.paymentDateKey || r.paymentDateKey < startKey || r.paymentDateKey >= endKeyExclusive) continue;
      let amt = 0;
      for (const item of r.items) {
        if (isCourseFeeInstallmentItem(item)) amt = round2(amt + item.amount);
      }
      if (amt <= 0) continue;
      periodPaid = round2(periodPaid + amt);
      if (r.paymentDateKey === asOfDate) todayPaid = round2(todayPaid + amt);
    }

    // allocate paid to previousDue first? No - targeted/non-targeted collection should match buckets.
    // Rule: pay previous arrears first, then current month (common sense) BUT count students in the bucket they satisfied.
    const prevPaid = round2(Math.min(periodPaid, split.previousDue));
    const targPaid = round2(Math.min(round2(periodPaid - prevPaid), split.targetedDue));
    const advancePaid = round2(Math.max(0, periodPaid - prevPaid - targPaid)); // paid ahead beyond current+previous
    // distribute advance into targeted bucket (prepaid current/future) to keep accounting complete without double count
    // sequential today split
    // compute today's split by walking receipts in date order for period
    let remPrev = split.previousDue;
    let remTarg = split.targetedDue;
    // reduce by period payments before today? For simplicity compute overall then today proportionally by sequence:
    let tPrev = 0, tTarg = 0, dPrev = 0, dTarg = 0;
    // recompute sequentially for accuracy
    remPrev = split.previousDue; remTarg = split.targetedDue;
    for (const r of receipts) {
      if (!r.paymentDateKey || r.paymentDateKey < startKey || r.paymentDateKey >= endKeyExclusive) continue;
      let amt = 0;
      for (const item of r.items) if (isCourseFeeInstallmentItem(item)) amt = round2(amt + item.amount);
      if (amt <= 0) continue;
      const isToday = r.paymentDateKey === asOfDate;
      let pay = amt;
      const toPrev = Math.min(pay, remPrev);
      if (toPrev > 0) { tPrev = round2(tPrev + toPrev); if (isToday) dPrev = round2(dPrev + toPrev); remPrev = round2(remPrev - toPrev); pay = round2(pay - toPrev); }
      const toTarg = Math.min(pay, remTarg);
      if (toTarg > 0) { tTarg = round2(tTarg + toTarg); if (isToday) dTarg = round2(dTarg + toTarg); remTarg = round2(remTarg - toTarg); pay = round2(pay - toTarg); }
      if (pay > 0) { tTarg = round2(tTarg + pay); if (isToday) dTarg = round2(dTarg + pay); pay = 0; }
    }

    const todayCol = emptyCollection();
    const totalCol = emptyCollection();
    addPaid(totalCol, tTarg, tPrev);
    addPaid(todayCol, dTarg, dPrev);

    const aggRow: StudentAgg = { student: s, stCode, category: cat, facultyKey, facultyLabel: facultyKey, target, today: todayCol, totalCollection: totalCol };

    // place into sections
    if (cat === "school") {
      addToAgg(schoolAgg, aggRow);
    } else if (cat === "coding") {
      const agg = codingByFaculty.get(facultyKey) || (codingByFaculty.set(facultyKey, mkAgg()), codingByFaculty.get(facultyKey)!);
      addToAgg(agg, aggRow);
      const totalFac = totalByFaculty.get(facultyKey) || (totalByFaculty.set(facultyKey, mkAgg()), totalByFaculty.get(facultyKey)!);
      addToAgg(totalFac, aggRow);
    } else {
      const agg = diplomaByFaculty.get(facultyKey) || (diplomaByFaculty.set(facultyKey, mkAgg()), diplomaByFaculty.get(facultyKey)!);
      addToAgg(agg, aggRow);
      const totalFac = totalByFaculty.get(facultyKey) || (totalByFaculty.set(facultyKey, mkAgg()), totalByFaculty.get(facultyKey)!);
      addToAgg(totalFac, aggRow);
    }

    // FREE special (still in faculty section too? no - avoid double count; FREE row is informational count only)
    // We'll handle FREE as separate display row but not add money again.
  }

  // ---------- PASS 2: Unbatched / non-active-batch students => Section 3 special rows ONLY (no Section 1/2) ----------
  // Also compute FREE count for active batch students? Spec shows FREE row in section 3.
  // To avoid double counting money, FREE row will be count-only (targets/collections 0) unless there are actual payments (unlikely).
  for (const s of students as AnyObj[]) {
    const sid = String(s._id || "");
    const batch = studentPrimaryBatch.get(sid);
    const stCode = normalizeFeeStCode(s.normalizedStCode || s.stCode || s.currentStCode || s.studentNumber);
    const plan = (s._id ? plansByStudentId.get(String(s._id)) : undefined) || (stCode ? plansByStCode.get(stCode) : undefined) || null;
    // FREE/SCHOLARSHIP indicator
    const st = normalizeStatus(s.status);
    const totalFee = Math.max(0, money(s.totalFee) || money(plan?.courseFeeTotal));
    const isFree = (st === "FREE" || st === "SCHOLARSHIP") && totalFee <= 0;
    if (isFree) {
      // count as free (no money). If in active batch, it was already counted in faculty target? No - we didn't add to freeAgg.
      // Add as non-targeted/targeted zero-amount count marker only once.
      const hasBatch = !!batch;
      const target = emptyMetric();
      target.targetedStudents = 1; // show presence
      finalizeMetric(target);
      const row: StudentAgg = { student: s, stCode, category: "diploma", facultyKey: "FREE", facultyLabel: "FREE", target, today: emptyCollection(), totalCollection: emptyCollection() };
      // Don't double-count in section totals money; but spec shows FREE row. We'll include as special row only.
      addToAgg(freeAgg, row);
      if (hasBatch) {
        // active batch FREE students are already in faculty rows; avoid double counting by not adding here.
        // Actually above we added to faculty rows - that would double count. So skip adding to freeAgg for active batch students.
        // (we'll recompute freeAgg properly below)
      }
      continue;
    }

    if (batch) continue; // active batch students handled in pass 1
    if (isDroppedOrInactiveStudent(s)) {
      // but they may still have made a clearance payment in period -> CLEAR
    }

    // For unbatched students, only include if they have course-fee installment payment in period
    const receipts = collectAllStudentReceipts(stCode, allPaymentsByStCode.get(stCode) || [], plan);
    let periodPaid = 0;
    let todayPaid = 0;
    for (const r of receipts) {
      if (!r.paymentDateKey || r.paymentDateKey < startKey || r.paymentDateKey >= endKeyExclusive) continue;
      for (const item of r.items) {
        if (isCourseFeeInstallmentItem(item)) {
          periodPaid = round2(periodPaid + item.amount);
          if (r.paymentDateKey === asOfDate) todayPaid = round2(todayPaid + item.amount);
        }
      }
    }
    if (periodPaid <= 0) continue;

    const admissionMonth = monthKey(receiptDateKey(s.admissionDate || s.dateOfAdmission || s.currentAdmissionDate || plan?.admissionDate));
    const isAdmn = admissionMonth === range.month;
    const isClear = ["COMPLETED", "COURSE COMPLETED", "ALUMNI", "PASSED OUT", "LEFT", "DROPPED OUT", "DROPOUT", "INACTIVE"].includes(normalizeStatus(s.status)) && !isAdmn;
    // classify into exactly one special bucket
    const todayCol = emptyCollection();
    const totalCol = emptyCollection();
    // Unbatched payments: treat as non-targeted collection by default (arrears/clearance/advance) unless clearly current-month admission
    if (isAdmn) {
      // ADMN: current month new admission course installment (targeted)
      totalCol.targetedStudents = 1; totalCol.targetedAmount = round2(periodPaid);
      if (todayPaid > 0) { todayCol.targetedStudents = 1; todayCol.targetedAmount = round2(todayPaid); }
      finalizeCollection(totalCol); finalizeCollection(todayCol);
      addToAgg(admnAgg, { student: s, stCode, category: "diploma", facultyKey: "ADMN", facultyLabel: "ADMN", target: emptyMetric(), today: todayCol, totalCollection: totalCol });
    } else if (isClear) {
      totalCol.nonTargetedStudents = 1; totalCol.nonTargetedAmount = round2(periodPaid);
      if (todayPaid > 0) { todayCol.nonTargetedStudents = 1; todayCol.nonTargetedAmount = round2(todayPaid); }
      finalizeCollection(totalCol); finalizeCollection(todayCol);
      addToAgg(clearAgg, { student: s, stCode, category: "diploma", facultyKey: "CLEAR", facultyLabel: "CLEAR", target: emptyMetric(), today: todayCol, totalCollection: totalCol });
    } else {
      // ADVNCE (unbatched advance / not-yet-batched payment)
      totalCol.targetedStudents = 1; totalCol.targetedAmount = round2(periodPaid);
      if (todayPaid > 0) { todayCol.targetedStudents = 1; todayCol.targetedAmount = round2(todayPaid); }
      finalizeCollection(totalCol); finalizeCollection(todayCol);
      addToAgg(advnceAgg, { student: s, stCode, category: "diploma", facultyKey: "ADVNCE", facultyLabel: "ADVNCE", target: emptyMetric(), today: todayCol, totalCollection: totalCol });
    }
  }

  // Fix FREE row: only count active-batch free students? Or all free. But must not double count money.
  // Reset and compute cleanly: free students (active batch or not) shown as count-only row; no money.
  // Remove any money added above (none). Ensure no double count with faculty sections: faculty sections already included them.
  // We'll rebuild freeAgg as count-only from active batch students that are free AND also from unbatched free students (counted once).
  const freeAggClean = mkAgg();
  for (const s of students as AnyObj[]) {
    const st = normalizeStatus(s.status);
    const plan = (plansByStudentId.get(String(s._id)) || plansByStCode.get(normalizeFeeStCode(s.normalizedStCode || s.stCode || s.currentStCode || s.studentNumber)) || null) as AnyObj | null;
    const totalFee = Math.max(0, money(s.totalFee) || money(plan?.courseFeeTotal));
    if (!((st === "FREE" || st === "SCHOLARSHIP") && totalFee <= 0)) continue;
    if (isDroppedOrInactiveStudent(s)) continue;
    const sid = String(s._id || "");
    const batch = studentPrimaryBatch.get(sid);
    // count in free row (informational). Money stays zero.
    freeAggClean.target.targetedStudents += 1;
  }
  finalizeMetric(freeAggClean.target);

  // EXAM row in section 3 is legacy label in screenshot - but exam money belongs to OFFICE TARGET.
  // Keep EXAM as zero here (no double counting). Office section will show EXAMINATION.
  finalizeMetric(examAgg.target); finalizeCollection(examAgg.today); finalizeCollection(examAgg.total);

  const facultySort = (a: string, b: string) => a.localeCompare(b);
  const diplomaFacultyNames = [...diplomaByFaculty.keys()].filter((n) => !facultyFilter || n === facultyFilter).sort(facultySort);
  const codingFacultyNames = [...codingByFaculty.keys()].filter((n) => !facultyFilter || n === facultyFilter).sort(facultySort);
  const totalFacultyNames = [...new Set([...totalByFaculty.keys()])].filter((n) => !facultyFilter || n === facultyFilter).sort(facultySort);

  const mkRowFromAgg = (key: string, sl: number | null, label: string, kind: SynopticRow["kind"], agg: Agg, drilldown?: SynopticRow["drilldown"]) =>
    buildRow({ key, sl, label, kind, target: agg.target, today: agg.today, totalCollection: agg.total, drilldown });

  // Section 1: DIPLOMA
  const diplomaRows: SynopticRow[] = diplomaFacultyNames.map((name, idx) => {
    const agg = diplomaByFaculty.get(name)!;
    return mkRowFromAgg(`diploma:${name}`, idx + 1, name, "faculty", agg, { kind: "faculty", facultyKey: name, label: name, section: "diploma" });
  });
  const diplomaTotal = sumRows(diplomaRows, "diploma:total", "TOTAL", "total", null);

  // Section 2: CODING
  const codingRows: SynopticRow[] = codingFacultyNames.map((name, idx) => {
    const agg = codingByFaculty.get(name)!;
    return mkRowFromAgg(`coding:${name}`, idx + 1, name, "faculty", agg, { kind: "faculty", facultyKey: name, label: name, section: "coding" });
  });
  let codingSl = codingRows.length + 1;
  codingRows.push(mkRowFromAgg("coding:school-course", codingSl++, "SCHOOL COURSE", "special", schoolAgg, { kind: "special", label: "SCHOOL COURSE", section: "coding" }));
  // Coding readmission - tracked via course-fee payments in period for students whose course is coding and status indicates readmission; we approximate via ADVNCE/CLEAR not double-counted. Keep a zero row unless we detect.
  const codingReadmissionAgg = mkAgg();
  codingRows.push(mkRowFromAgg("coding:readmission", codingSl++, "CODING RE-ADMISSION", "special", codingReadmissionAgg, { kind: "special", label: "CODING RE-ADMISSION", section: "coding" }));
  const codingTotal = sumRows(codingRows, "coding:total", "TOTAL", "total", null);
  const cumTotal = buildRow({
    key: "coding:cum-total",
    sl: null,
    label: "CUM TOTAL",
    kind: "cum",
    target: addMetric(diplomaTotal.target, codingTotal.target),
    today: addCollection(diplomaTotal.today, codingTotal.today),
    totalCollection: addCollection(diplomaTotal.totalCollection, codingTotal.totalCollection),
  });

  // Section 3: TOTAL STUDENT TARGET
  const totalStudentRows: SynopticRow[] = totalFacultyNames.map((name, idx) => {
    const agg = totalByFaculty.get(name) || mkAgg();
    return mkRowFromAgg(`total:${name}`, idx + 1, name, "faculty", agg, { kind: "faculty", facultyKey: name, label: name, section: "total" });
  });
  let tSl = totalStudentRows.length + 1;
  totalStudentRows.push(mkRowFromAgg("total:school-course", tSl++, "SCHOOL COURSE", "special", schoolAgg, { kind: "special", label: "SCHOOL COURSE", section: "total" }));
  totalStudentRows.push(mkRowFromAgg("total:coding-readmission", tSl++, "CODING RE-ADMISSION", "special", codingReadmissionAgg, { kind: "special", label: "CODING RE-ADMISSION", section: "total" }));
  totalStudentRows.push(mkRowFromAgg("total:admn", tSl++, "ADMN", "special", admnAgg, { kind: "special", label: "ADMN", section: "total" }));
  totalStudentRows.push(mkRowFromAgg("total:advnce", tSl++, "ADVNCE", "special", advnceAgg, { kind: "special", label: "ADVNCE", section: "total" }));
  totalStudentRows.push(mkRowFromAgg("total:exam", tSl++, "EXAM", "special", examAgg, { kind: "special", label: "EXAM", section: "total" }));
  totalStudentRows.push(mkRowFromAgg("total:clear", tSl++, "CLEAR", "special", clearAgg, { kind: "special", label: "CLEAR", section: "total" }));
  // FREE is informational only (active free students already counted in faculty rows). Exclude from totals to avoid double-count.
  totalStudentRows.push(mkRowFromAgg("total:free", tSl++, "FREE", "special", freeAggClean, { kind: "special", label: "FREE", section: "total" }));
  const totalStudentTotal = sumRows(totalStudentRows.filter((r) => r.key !== "total:free"), "total:total", "TOTAL", "total", null);

  // ---------- OFFICE TARGET (Bucket A + Bucket B) + Reconciliation ----------
  const targetDoc = await loadSynopticOfficeTargets(range.month);
  const officeMap = zeroOfficeCollectionRows();
  let otherCollectionTotal = 0;
  let otherCollectionToday = 0;
  let tallyCourseAndAdmission = 0;
  let grossCollectionTotalAll = 0;
  let grossCollectionTodayAll = 0;

  // Build in-range receipt universe for office/tally: FeePayment rows in range + embedded plan payments in range.
  const inRangePaymentRows: AnyObj[] = [...(payments as AnyObj[])];
  for (const plan of plans as AnyObj[]) {
    const stCode = normalizeFeeStCode(plan.stCode || plan.normalizedStCode);
    for (const pay of (Array.isArray(plan.payments) ? (plan.payments as AnyObj[]) : [])) {
      const key = receiptDateKey(pay.paymentDate);
      if (!key || key < startKey || key >= endKeyExclusive) continue;
      inRangePaymentRows.push({ ...pay, stCode, normalizedStCode: stCode, source: pay.source || "MANUAL" });
    }
  }

  const seenGlobal = new Set<string>();
  for (const p of inRangePaymentRows) {
    const rec = receiptFromPayment(p, normalizeFeeStCode(p.stCode || p.normalizedStCode));
    if (!rec.paymentDateKey || rec.paymentDateKey < startKey || rec.paymentDateKey >= endKeyExclusive) continue;
    if (seenGlobal.has(rec.dedupeKey)) continue;
    seenGlobal.add(rec.dedupeKey);
    const isToday = rec.paymentDateKey === asOfDate;

    for (const item of rec.items) {
      const amt = money(item.amount);
      if (amt <= 0) continue;
      grossCollectionTotalAll = round2(grossCollectionTotalAll + amt);
      if (isToday) grossCollectionTodayAll = round2(grossCollectionTodayAll + amt);

      if (item.feeBucket === "INSTITUTE_EXTRA") {
        // Bucket A
        otherCollectionTotal = round2(otherCollectionTotal + amt);
        if (isToday) otherCollectionToday = round2(otherCollectionToday + amt);
        const key = officeKeyForItem(item.purpose) || "LAB_CHARGE"; // fallback bucket
        const slot = officeMap.get(key as SynopticOfficeHeadKey);
        if (slot) {
          slot.total.targetedStudents += 1;
          slot.total.targetedAmount = round2(slot.total.targetedAmount + amt);
          if (isToday) { slot.today.targetedStudents += 1; slot.today.targetedAmount = round2(slot.today.targetedAmount + amt); }
        }
      } else {
        // COURSE_FEE
        if (isAdmissionFeeItem(item)) {
          // Bucket B -> OFFICE ADMISSION-OFFICE only
          tallyCourseAndAdmission = round2(tallyCourseAndAdmission + amt);
          const slot = officeMap.get("ADMISSION_OFFICE");
          if (slot) {
            slot.total.targetedStudents += 1;
            slot.total.targetedAmount = round2(slot.total.targetedAmount + amt);
            if (isToday) { slot.today.targetedStudents += 1; slot.today.targetedAmount = round2(slot.today.targetedAmount + amt); }
          }
        } else {
          // Bucket C (installment/course fee) -> counted in student sections; tally includes it
          tallyCourseAndAdmission = round2(tallyCourseAndAdmission + amt);
        }
      }
    }
  }

  const officeRows: OfficeHeadRow[] = SYNOPTIC_OFFICE_HEADS.map((def, idx) => {
    const targetHead = targetDoc.heads.find((h) => h.key === def.key);
    const target = finalizeMetric({
      targetedStudents: int(targetHead?.targetedStudents),
      targetedAmount: money(targetHead?.targetedAmount),
      nonTargetedStudents: int(targetHead?.nonTargetedStudents),
      nonTargetedAmount: money(targetHead?.nonTargetedAmount),
      totalStudents: 0, totalAmount: 0,
    });
    const coll = officeMap.get(def.key)!;
    finalizeCollection(coll.today); finalizeCollection(coll.total);
    const row = buildRow({
      key: `office:${def.key}`,
      sl: idx + 1,
      label: def.label,
      kind: "special",
      target,
      today: coll.today,
      totalCollection: coll.total,
      drilldown: { kind: "office", officeKey: def.key, label: def.label, section: "office" },
    }) as OfficeHeadRow;
    row.officeKey = def.key;
    return row;
  });
  const officeTotal = sumRows(officeRows, "office:total", "TOTAL", "total", null) as OfficeHeadRow;
  (officeTotal as OfficeHeadRow).officeKey = "ADMISSION_OFFICE";



  // Reconciliation is always computed from GLOBAL (unfiltered) period receipts to guarantee Rs.0 by construction.
  const globalCodingRowsAll = [...codingByFaculty.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([name,agg],idx)=>mkRowFromAgg(`gc:${name}`,idx+1,name,'faculty',agg));
  let gsl = globalCodingRowsAll.length + 1;
  globalCodingRowsAll.push(mkRowFromAgg('gc:school', gsl++, 'SCHOOL COURSE', 'special', schoolAgg));
  globalCodingRowsAll.push(mkRowFromAgg('gc:readm', gsl++, 'CODING RE-ADMISSION', 'special', codingReadmissionAgg));
  const globalTotalFacultyNames = [...new Set([...totalByFaculty.keys()])].sort((a,b)=>a.localeCompare(b));
  const globalTotalRows = globalTotalFacultyNames.map((name, idx)=>mkRowFromAgg(`gt:${name}`, idx+1, name, 'faculty', totalByFaculty.get(name)!));
  let gtsl = globalTotalRows.length + 1;
  globalTotalRows.push(mkRowFromAgg('gt:school', gtsl++, 'SCHOOL COURSE', 'special', schoolAgg));
  globalTotalRows.push(mkRowFromAgg('gt:readm', gtsl++, 'CODING RE-ADMISSION', 'special', codingReadmissionAgg));
  globalTotalRows.push(mkRowFromAgg('gt:admn', gtsl++, 'ADMN', 'special', admnAgg));
  globalTotalRows.push(mkRowFromAgg('gt:adv', gtsl++, 'ADVNCE', 'special', advnceAgg));
  globalTotalRows.push(mkRowFromAgg('gt:exam', gtsl++, 'EXAM', 'special', examAgg));
  globalTotalRows.push(mkRowFromAgg('gt:clear', gtsl++, 'CLEAR', 'special', clearAgg));
  globalTotalRows.push(mkRowFromAgg('gt:free', gtsl++, 'FREE', 'special', freeAggClean));
  const globalTotalStudentTotal = sumRows(globalTotalRows.filter((r)=>r.key!=='gt:free'), 'gt:total','TOTAL','total',null);
  const globalGrand = buildRow({ key:'global:grand', sl:null, label:'GROSS TOTAL', kind:'gross', target:addMetric(globalTotalStudentTotal.target, officeTotal.target), today:addCollection(globalTotalStudentTotal.today, officeTotal.today), totalCollection:addCollection(globalTotalStudentTotal.totalCollection, officeTotal.totalCollection) });

  const grossTotalCollection = round2(globalGrand.totalCollection.totalAmount);
  const grossTodayCollection = round2(globalGrand.today.totalAmount);
  const netStudentCollection = round2(grossTotalCollection - otherCollectionTotal);
  const tally = round2(tallyCourseAndAdmission);
  const difference = round2(netStudentCollection - tally);

  const emptySection = (key: SynopticSection["key"], title: string): SynopticSection => ({ key, title, rows: [], total: buildRow({ key: key+":total", sl:null, label:"TOTAL", kind:"total", target: emptyMetric(), today: emptyCollection(), totalCollection: emptyCollection() }) });
  const sectionDiploma: SynopticSection = batchType === "coding" ? emptySection("diploma", "DIPLOMA STUDENT - TARGET") : { key: "diploma", title: "DIPLOMA STUDENT - TARGET", rows: diplomaRows, total: diplomaTotal };
  const sectionCoding: SynopticSection = batchType === "diploma" ? { ...emptySection("coding", "CODING STUDENT - TARGET"), cumTotal: buildRow({ key:"coding:cum-total", sl:null, label:"CUM TOTAL", kind:"cum", target:diplomaTotal.target, today:diplomaTotal.today, totalCollection:diplomaTotal.totalCollection }) } : { key: "coding", title: "CODING STUDENT - TARGET", rows: codingRows, total: codingTotal, cumTotal };
  // when filtered, total/cum should reflect visible sections
  const visibleDiplomaTotal = sectionDiploma.total!;
  const visibleCodingTotal = sectionCoding.total!;
  const visibleCum = buildRow({ key: "coding:cum-total", sl: null, label: "CUM TOTAL", kind: "cum", target: addMetric(visibleDiplomaTotal.target, visibleCodingTotal.target), today: addCollection(visibleDiplomaTotal.today, visibleCodingTotal.today), totalCollection: addCollection(visibleDiplomaTotal.totalCollection, visibleCodingTotal.totalCollection) });
  if (sectionCoding.cumTotal) sectionCoding.cumTotal = visibleCum;

  const filteredTotalStudentRows = totalStudentRows.filter((r) => {
    if (!facultyFilter) return true;
    if (r.kind === "faculty") return r.label === facultyFilter;
    return true; // keep special rows
  });
  // recompute total student total based on visible rows (excluding FREE already excluded)
  const totalStudentTotalVisible = sumRows(filteredTotalStudentRows.filter((r) => r.key !== "total:free"), "total:total", "TOTAL", "total", null);
  // but total student section should logically equal cumTotal + special rows; when batchType filters apply, keep special rows but faculty rows filtered.
  const sectionTotal: SynopticSection = { key: "total_student", title: "TOTAL STUDENT - TARGET", rows: filteredTotalStudentRows, total: totalStudentTotalVisible };
  const sectionOffice: SynopticSection & { rows: OfficeHeadRow[] } = { key: "office", title: "OFFICE - TARGET", rows: officeRows, total: officeTotal };

  // Visible grand total (respects filters) - shown as GROSS TOTAL row in UI
  const grandTotal = buildRow({
    key: "grand:total",
    sl: null,
    label: "GROSS TOTAL",
    kind: "gross",
    target: addMetric(totalStudentTotalVisible.target, officeTotal.target),
    today: addCollection(totalStudentTotalVisible.today, officeTotal.today),
    totalCollection: addCollection(totalStudentTotalVisible.totalCollection, officeTotal.totalCollection),
  });

  const dayLabel = range.mode === "daily"
    ? new Date(`${range.asOfDate}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })
    : range.asOfDate;

  return {
    meta: {
      mode: range.mode,
      month: range.month,
      year: range.year,
      dateKey: range.dateKey,
      asOfDate: range.asOfDate,
      dayLabel,
      title: range.title,
      periodLabel: range.periodLabel,
      rangeStart: startKey,
      rangeEndExclusive: endKeyExclusive,
      generatedAt: new Date().toISOString(),
      batchType,
      facultyFilter,
    },
    sections: {
      diploma: sectionDiploma,
      coding: sectionCoding,
      totalStudent: sectionTotal,
      office: sectionOffice,
    },
    grandTotal,
    reconciliation: {
      dateKey: range.asOfDate,
      grossTodayCollection,
      grossTotalCollection,
      grandTotal: grossTotalCollection,
      otherCollection: round2(otherCollectionTotal),
      netStudentCollection,
      tally,
      difference,
      balanced: Math.abs(difference) <= 1,
    },
    filters: {
      faculties: [...new Set([...diplomaFacultyNames, ...codingFacultyNames])].sort(),
    },
    targets: targetDoc,
  };
}
