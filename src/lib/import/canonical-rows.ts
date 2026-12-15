import { financialYearForIstDate, istDateKey } from "@/lib/ist-date";
import { buildStudentQuality, cleanStudentName, extractNormalizedStCode, normalizeAddress, normalizeCourse, normalizeFormNo, normalizeGender, parsePhones, parseSafeDate } from "@/lib/import/canonical";
import {
  canonicalPurpose,
  resolveFeeBucket,
  type FeeBucket,
  type FeePurpose,
} from "@/lib/student-import/course-fee-rules";

export type RawStudentRow = Record<string, unknown> & { __row?: number };
export type RawFeeRow = Record<string, unknown> & { __row?: number; __sheet?: string };

export type NormalizedStudent = {
  stCode: string;
  set: Record<string, unknown>;
  issues: string[];
  warnings: string[];
};

export type ParsedFeeItem = {
  purpose: FeePurpose;
  type: string;
  amount: number;
  feeBucket: FeeBucket;
  installmentMonth: string;
};

export type ParsedPaymentList = {
  stCode: string;
  mrNo: string;
  normalizedMrNo: string;
  normalizedPaymentKey: string;
  financialYear: string;
  paymentDate: Date | null;
  paymentDateKey: string;
  amountPaid: number;
  admissionFee: number;
  installmentFee: number;
  mainFeeTotal: number;
  otherFees: {
    registrationFee: number;
    labCharge: number;
    lateFine: number;
    idCard: number;
    examFee: number;
    kits: number;
    certificateCorrection: number;
    legacyOther: number;
  };
  otherFeesTotal: number;
  feeBucket: FeeBucket | "MIXED";
  items: ParsedFeeItem[];
  paymentMode: string;
  paymentModeRaw: string;
  transactionId: string;
  studentNameClean: string;
  rawStudentName: string;
  course: string;
  flags: string[];
};

export type NormalizedFee = {
  stCode: string;
  mrNo: string;
  normalizedMrNo: string;
  normalizedPaymentKey: string;
  financialYear: string;
  paymentDate: Date;
  amountPaid: number;
  feeBucket: FeeBucket | "MIXED";
  admissionFee: number;
  installmentFee: number;
  mainFeeTotal: number;
  items: ParsedFeeItem[];
  flags: string[];
  paymentMode: string;
  transactionId: string;
  otherFees: ParsedPaymentList["otherFees"];
  otherFeesTotal: number;
  set: Record<string, unknown>;
  warnings: string[];
};

export function normalizeMrNo(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/\.0+$/, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
}

function value(row: RawStudentRow, ...keys: string[]): unknown {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== "") return row[key];
  }
  return "";
}

export function normalizeStudentRow(row: RawStudentRow): NormalizedStudent | null {
  const stCode = extractNormalizedStCode(
    value(row, "St_Code", "stCode", "RegistrationNo", "registrationNo", "regnNo"),
    value(row, "St_Name", "stName", "name", "fullName")
  );
  if (!stCode) return null;

  const rawName = String(value(row, "St_Name", "stName", "name", "fullName") ?? "").trim();
  const cleanName = cleanStudentName(rawName, stCode);
  const dob = parseSafeDate(value(row, "D_O_B", "dob", "dateOfBirth"));
  const admission = parseSafeDate(value(row, "D_O_A", "admissionDate", "dateOfAdmission"));
  const gender = normalizeGender(value(row, "Sex", "sex", "gender"));
  const parsedPhones = parsePhones(value(row, "Ph_no", "phones", "phone", "mobile"));
  const address = normalizeAddress(value(row, "Address", "address"));
  const qualification = String(value(row, "Qualification", "qualification") ?? "").trim();
  const formNo = normalizeFormNo(value(row, "Form_no", "formNo", "formNumber"));
  const course = normalizeCourse(value(row, "Course", "course"));
  const rawDob = dob.raw;

  const issues: string[] = [];
  const warnings: string[] = [];
  if (dob.invalid) issues.push("INVALID_DOB");
  if (gender === null && String(value(row, "Sex", "sex", "gender")).trim()) issues.push("INVALID_GENDER");
  if (!admission.date) issues.push("INVALID_ADMISSION_DATE");
  if (parsedPhones.invalid.length) warnings.push("INVALID_PHONE");
  if (!cleanName) warnings.push("MISSING_NAME");

  const quality = buildStudentQuality({
    dob: dob.date,
    fatherName: String(value(row, "St_Father", "fatherName") ?? "").trim() || null,
    address: address || null,
    primaryPhone: parsedPhones.primaryPhone,
    qualification: qualification || null,
    formNo: formNo || null,
    gender,
    dataIssues: issues
  });

  const set: Record<string, unknown> = {
    stCode,
    stCodeNumeric: Number(stCode.replace(/[^0-9]/g, "")) || 0,
    fullName: cleanName || stCode,
    studentName: cleanName,
    applicantName: cleanName,
    normalizedStCode: stCode,
    currentStCode: stCode,
    studentNumber: stCode,
    studentCode: stCode,
    rawName,
    cleanName,
    dob: dob.date,
    dateOfBirth: dob.date,
    rawDob,
    gender: gender ?? "",
    sex: gender ?? "",
    fatherName: String(value(row, "St_Father", "fatherName") ?? "").trim(),
    fatherOrHusbandName: String(value(row, "St_Father", "fatherName") ?? "").trim(),
    address,
    presentAddress: address,
    sourceAddressRaw: String(value(row, "Address", "address") ?? ""),
    phones: parsedPhones.phones,
    phoneNumbers: parsedPhones.phones,
    primaryPhone: parsedPhones.primaryPhone,
    studentMobile: parsedPhones.primaryPhone ?? "",
    mobileNumber: parsedPhones.primaryPhone ?? "",
    qualification,
    sourceQualification: qualification,
    formNo,
    formNumber: formNo,
    course,
    courseName: course,
    currentCourse: course,
    admissionDate: admission.date,
    dateOfAdmission: admission.date,
    currentAdmissionDate: admission.date,
    missingFields: quality.missingFields,
    dataIssues: quality.dataIssues,
    isProfileComplete: quality.isProfileComplete,
    dataStatus: quality.isProfileComplete ? "COMPLETE" : "INCOMPLETE",
    source: "EXCEL_IMPORT",
    lastImportedAt: new Date()
  };

  return { stCode, set, issues, warnings };
}

function completeness(row: RawStudentRow): number {
  let score = 0;
  for (const [key, val] of Object.entries(row)) {
    if (["__row", "stCode", "St_Code"].includes(key)) continue;
    if (val !== null && val !== undefined && String(val).trim() !== "") score++;
  }
  return score;
}

export function dedupeStudentRows(rows: RawStudentRow[]): { rows: RawStudentRow[]; conflicts: Array<{ stCode: string; rowNumber: number; primaryName: string; conflictingName: string }> } {
  const byCode = new Map<string, RawStudentRow>();
  const conflicts: Array<{ stCode: string; rowNumber: number; primaryName: string; conflictingName: string }> = [];
  for (const row of rows) {
    const stCode = extractNormalizedStCode(value(row, "St_Code", "stCode", "regnNo"), value(row, "St_Name", "name"));
    if (!stCode) continue;
    const existing = byCode.get(stCode);
    if (!existing) {
      byCode.set(stCode, row);
      continue;
    }
    conflicts.push({
      stCode,
      rowNumber: Number(row.__row ?? 0),
      primaryName: String(value(existing, "St_Name", "name") ?? ""),
      conflictingName: String(value(row, "St_Name", "name") ?? "")
    });
    if (completeness(row) > completeness(existing)) byCode.set(stCode, row);
  }
  return { rows: [...byCode.values()].sort((a, b) => Number(a.__row ?? 0) - Number(b.__row ?? 0)), conflicts };
}

/** Indian financial year label for a payment date (April–March). */
export function financialYearForPaymentDate(date: Date): string {
  return financialYearForIstDate(date);
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

function moneyValue(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? Math.max(0, round2(value)) : 0;
  const cleaned = String(value ?? "").replace(/[^0-9.,-]/g, "").replace(/,/g, "");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.max(0, round2(parsed)) : 0;
}

function emptyOtherFees(): ParsedPaymentList["otherFees"] {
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

/** Maps free-text "Others" labels (including typos) onto canonical purposes. */
function purposeFromOthersLabel(label: string): FeePurpose {
  const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (!key) return "Other";
  if (/reg|regist|regest|registretion|regestration/.test(key)) return "Registration Fee";
  if (key.includes("lab")) return "Lab Charge";
  if (key.includes("late")) return "Late Fine";
  if (key.includes("idcard")) return "ID Card Fee";
  if (key.includes("exam")) return "Exam Fee";
  if (key.includes("kit")) return "Kits";
  if (key.includes("cert")) return "Certificate Correction";
  if (key.includes("other") || key.includes("misc")) return "Other";
  return canonicalPurpose(label);
}

/**
 * Parses the multi-line / comma-separated "Others" cell, e.g.
 * "LAB CHARGE:- 20.00" or "REGISTRETION-100" or
 * "LAB CHARGE:- 90.00 , REGISTRATION FEE:- 100.00".
 */
function parseOthersText(text: string, flags: string[]): ParsedFeeItem[] {
  if (!text) return [];
  const items: ParsedFeeItem[] = [];
  const parts = text.split(/[,\n;+]+/).map((part) => part.trim()).filter(Boolean);
  for (const part of parts) {
    const match = part.match(/(\d+(?:\.\d{1,4})?)\s*$/);
    if (!match || match.index === undefined) {
      flags.push("OTHERS_UNPARSED");
      continue;
    }
    const amount = moneyValue(match[1]);
    if (amount <= 0) {
      flags.push("OTHERS_ZERO_AMOUNT");
      continue;
    }
    const rawLabel = part.slice(0, match.index).replace(/[\s:;=+\-]+$/, "").trim();
    const label = rawLabel || "Other";
    const purpose = purposeFromOthersLabel(label);
    items.push({
      purpose,
      type: label.toUpperCase(),
      amount,
      feeBucket: resolveFeeBucket(purpose),
      installmentMonth: "",
    });
  }
  return items;
}

function extractTransactionId(modeRaw: string): string {
  const match = modeRaw.match(/(?:txn\s*(?:id)?|utr|ref(?:erence)?(?:\s*(?:no|number))?)\s*[:#.-]?\s*([a-z0-9][a-z0-9/-]{3,})/i);
  return match ? match[1] : "";
}

function normalizeMode(value: unknown): { raw: string; mode: "CASH" | "ONLINE" } {
  const raw = String(value ?? "").trim();
  if (/cash/i.test(raw)) return { raw, mode: "CASH" };
  return { raw, mode: "ONLINE" };
}

/**
 * Dedicated parser for one "STUDENT PAYMENT LIST" row.
 *
 * It understands the daily sheet layout (Admission Fees / Installment /
 * Others / Total + a multi-line Mode cell carrying the online Txn ID) and the
 * legacy fee sheet layout (Amt_Paid with no breakdown). Monetary components are
 * itemised into the two accounting buckets, and a single rounding-drift item
 * in `Others` is snapped to `Total - Admission - Installment` within ₹1.
 */
export function parsePaymentListRow(row: RawFeeRow): ParsedPaymentList {
  const flags: string[] = [];
  const rawCode = value(row, "St_Code", "stCode", "RegistrationNo", "registrationNo", "regnNo");
  const rawStudentName = String(value(row, "St_Name", "St_Name_cr", "studentName", "name", "fullName") ?? "").trim();
  const stCode = extractNormalizedStCode(rawCode, rawStudentName);
  const mrNo = String(value(row, "MR_No", "MR No.", "mrNo", "receiptNo") ?? "").trim().replace(/\.0+$/, "");
  const normalizedMrNo = normalizeMrNo(mrNo);
  const payment = parseSafeDate(value(row, "D_O_P", "DOP", "paymentDate", "dateOfPayment", "Date of Payment"));
  const studentNameClean = String(value(row, "St_Name_cr", "studentNameClean") ?? "").trim() || cleanStudentName(rawStudentName, stCode);
  const course = String(value(row, "Course", "course") ?? "").trim();

  const admissionFee = moneyValue(value(row, "Admission_Fees", "Admission Fees", "admissionFee", "admission"));
  let installmentFee = moneyValue(value(row, "Installment_Fee", "Installment", "installmentFee", "installment"));
  const othersRaw = String(value(row, "Others_Fees", "Others", "otherFees", "other") ?? "").trim();
  const totalRaw = moneyValue(value(row, "Total_Fees", "Total", "total", "Amt_Paid", "amountPaid", "amount", "totalAmount"));
  const hasBreakdownColumn = [
    "Admission_Fees", "Admission Fees", "admissionFee", "admission",
    "Installment_Fee", "Installment", "installmentFee", "installment",
    "Others_Fees", "Others", "otherFees", "other",
  ].some((key) => Object.prototype.hasOwnProperty.call(row, key) && String(row[key] ?? "").trim() !== "");

  const parsedOthers = parseOthersText(othersRaw, flags);
  let othersTotal = round2(parsedOthers.reduce((sum, item) => sum + item.amount, 0));

  // Legacy fee sheet: a single "Amt_Paid" column is the course installment.
  if (!hasBreakdownColumn && admissionFee <= 0 && installmentFee <= 0 && parsedOthers.length === 0 && totalRaw > 0) {
    installmentFee = totalRaw;
  }

  let total = totalRaw > 0 ? totalRaw : round2(admissionFee + installmentFee + othersTotal);

  if (totalRaw > 0) {
    const expectedOthers = round2(totalRaw - admissionFee - installmentFee);
    const difference = round2(expectedOthers - othersTotal);
    if (parsedOthers.length === 1 && expectedOthers >= 0 && Math.abs(difference) > 0.004 && Math.abs(difference) < 1) {
      const item = parsedOthers[0];
      item.amount = round2(item.amount + difference);
      if (item.amount < 0) item.amount = 0;
      othersTotal = round2(parsedOthers.reduce((sum, entry) => sum + entry.amount, 0));
      flags.push("OTHERS_ROUNDED_TO_MATCH_TOTAL");
    } else if (parsedOthers.length === 0 && expectedOthers >= 0.01 && expectedOthers < 1) {
      parsedOthers.push({ purpose: "Other", type: "Other", amount: expectedOthers, feeBucket: "INSTITUTE_EXTRA", installmentMonth: "" });
      othersTotal = expectedOthers;
      flags.push("OTHERS_INFERRED_FROM_TOTAL");
    } else if (Math.abs(difference) >= 1) {
      flags.push("TOTAL_MISMATCH");
    } else if (Math.abs(difference) > 0.004) {
      flags.push("OTHERS_ROUNDING_SKIPPED");
    }
  }

  if (!(total > 0)) total = round2(admissionFee + installmentFee + othersTotal);

  const otherFees = emptyOtherFees();
  for (const item of parsedOthers) {
    switch (item.purpose) {
      case "Registration Fee": otherFees.registrationFee = round2(otherFees.registrationFee + item.amount); break;
      case "Lab Charge": otherFees.labCharge = round2(otherFees.labCharge + item.amount); break;
      case "Late Fine": otherFees.lateFine = round2(otherFees.lateFine + item.amount); break;
      case "ID Card Fee": otherFees.idCard = round2(otherFees.idCard + item.amount); break;
      case "Exam Fee": otherFees.examFee = round2(otherFees.examFee + item.amount); break;
      case "Kits": otherFees.kits = round2(otherFees.kits + item.amount); break;
      case "Certificate Correction": otherFees.certificateCorrection = round2(otherFees.certificateCorrection + item.amount); break;
      default: otherFees.legacyOther = round2(otherFees.legacyOther + item.amount); break;
    }
  }
  const otherFeesTotal = round2(
    otherFees.registrationFee + otherFees.labCharge + otherFees.lateFine + otherFees.idCard +
    otherFees.examFee + otherFees.kits + otherFees.certificateCorrection + otherFees.legacyOther,
  );

  const items: ParsedFeeItem[] = [];
  if (admissionFee > 0) {
    items.push({ purpose: "Admission Fee", type: "Admission Fee", amount: admissionFee, feeBucket: "COURSE_FEE", installmentMonth: "" });
  }
  if (installmentFee > 0) {
    items.push({ purpose: "Installment", type: "Installment", amount: installmentFee, feeBucket: "COURSE_FEE", installmentMonth: "" });
  }
  items.push(...parsedOthers);

  const mainFeeTotal = round2(admissionFee + installmentFee);
  const feeBucket: FeeBucket | "MIXED" =
    mainFeeTotal > 0 && otherFeesTotal > 0 ? "MIXED" : otherFeesTotal > 0 ? "INSTITUTE_EXTRA" : "COURSE_FEE";
  const financialYear = payment.date ? financialYearForPaymentDate(payment.date) : "";
  const normalizedPaymentKey = stCode && normalizedMrNo ? `${stCode}|${normalizedMrNo}|${financialYear}` : "";
  const mode = normalizeMode(value(row, "Mode_Of_Payment", "Mode of payment", "paymentMode", "paymentMethod", "mode"));
  const explicitTxn = String(value(row, "Txn_ID", "Txn ID", "UTR", "transactionId", "referenceNumber") ?? "").trim();
  const transactionId = explicitTxn || extractTransactionId(mode.raw);

  return {
    stCode,
    mrNo,
    normalizedMrNo,
    normalizedPaymentKey,
    financialYear,
    paymentDate: payment.date,
    paymentDateKey: payment.date ? istDateKey(payment.date) : "",
    amountPaid: total,
    admissionFee,
    installmentFee,
    mainFeeTotal,
    otherFees,
    otherFeesTotal,
    feeBucket,
    items,
    paymentMode: mode.mode,
    paymentModeRaw: mode.raw,
    transactionId,
    studentNameClean,
    rawStudentName,
    course,
    flags,
  };
}

export function normalizeFeeRow(row: RawFeeRow): NormalizedFee | null {
  const parsed = parsePaymentListRow(row);
  const warnings: string[] = [...parsed.flags];
  if (!parsed.stCode) warnings.push("MISSING_CODE");
  if (!parsed.mrNo) warnings.push("MISSING_MR_NO");
  if (!parsed.paymentDate) warnings.push("INVALID_PAYMENT_DATE");
  if (!(parsed.amountPaid > 0)) warnings.push("INVALID_AMOUNT");
  if (!parsed.stCode || !parsed.mrNo || !parsed.paymentDate || !(parsed.amountPaid > 0)) return null;

  const paymentDate = parsed.paymentDate;
  const otherFees = parsed.otherFees;
  return {
    stCode: parsed.stCode,
    mrNo: parsed.mrNo,
    normalizedMrNo: parsed.normalizedMrNo,
    normalizedPaymentKey: parsed.normalizedPaymentKey,
    financialYear: parsed.financialYear,
    paymentDate,
    amountPaid: parsed.amountPaid,
    feeBucket: parsed.feeBucket,
    admissionFee: parsed.admissionFee,
    installmentFee: parsed.installmentFee,
    mainFeeTotal: parsed.mainFeeTotal,
    items: parsed.items,
    flags: parsed.flags,
    paymentMode: parsed.paymentMode,
    transactionId: parsed.transactionId,
    otherFees,
    otherFeesTotal: parsed.otherFeesTotal,
    warnings,
    set: {
      stCode: parsed.stCode,
      normalizedStCode: parsed.stCode,
      mrNo: parsed.mrNo,
      normalizedMrNo: parsed.normalizedMrNo,
      normalizedPaymentKey: parsed.normalizedPaymentKey,
      financialYear: parsed.financialYear,
      paymentDate,
      paymentDateKey: parsed.paymentDateKey,
      amountPaid: parsed.amountPaid,
      amtPaid: parsed.amountPaid,
      totalAmount: parsed.amountPaid,
      feeBucket: parsed.feeBucket,
      admissionFee: parsed.admissionFee,
      installmentFee: parsed.installmentFee,
      mainFeeTotal: parsed.mainFeeTotal,
      otherFees,
      otherFeesTotal: parsed.otherFeesTotal,
      lateFinePaid: otherFees.lateFine,
      registrationFee: otherFees.registrationFee,
      items: parsed.items,
      breakup: {
        admissionFee: parsed.admissionFee,
        installment: parsed.installmentFee,
        courseFee: 0,
        registrationFee: otherFees.registrationFee,
        idCardFee: otherFees.idCard,
        labCharge: otherFees.labCharge,
        lateFine: otherFees.lateFine,
        other: otherFees.legacyOther,
      },
      paymentMode: parsed.paymentMode,
      transactionId: parsed.transactionId,
      referenceNumber: parsed.transactionId,
      studentNameClean: parsed.studentNameClean,
      rawStudentName: parsed.rawStudentName,
      course: parsed.course,
      source: "EXCEL_IMPORT",
      sourceRow: Number(row.__row ?? 0),
      sourceSheet: String(row.__sheet ?? ""),
    },
  };
}

export type FeeSheetSummary = {
  sheet: string;
  receipts: number;
  admission: number;
  installment: number;
  lab: number;
  registration: number;
  otherExtras: number;
  total: number;
  flags: string[];
};

/** Per-sheet preview totals used by the import UI before committing. */
export function summarizeFeeRowsBySheet(rows: RawFeeRow[]): FeeSheetSummary[] {
  const bySheet = new Map<string, FeeSheetSummary>();
  for (const row of rows) {
    const normalized = normalizeFeeRow(row);
    if (!normalized) continue;
    const sheet = String(row.__sheet ?? "Sheet");
    const entry = bySheet.get(sheet) ?? {
      sheet, receipts: 0, admission: 0, installment: 0, lab: 0, registration: 0, otherExtras: 0, total: 0, flags: [],
    };
    entry.receipts += 1;
    entry.admission = round2(entry.admission + normalized.admissionFee);
    entry.installment = round2(entry.installment + normalized.installmentFee);
    entry.lab = round2(entry.lab + normalized.otherFees.labCharge);
    entry.registration = round2(entry.registration + normalized.otherFees.registrationFee);
    entry.otherExtras = round2(entry.otherExtras + normalized.otherFeesTotal);
    entry.total = round2(entry.total + normalized.amountPaid);
    for (const flag of normalized.flags) if (!entry.flags.includes(flag)) entry.flags.push(flag);
    bySheet.set(sheet, entry);
  }
  return [...bySheet.values()];
}


export function feeKey(row: { stCode: string; mrNo: string; paymentDate: Date; amountPaid: number }): string {
  const normalizedMr = normalizeMrNo(row.mrNo);
  if (normalizedMr) return `${row.stCode}|${normalizedMr}|${financialYearForPaymentDate(row.paymentDate)}`;
  return `${row.stCode}|${row.mrNo}|${row.paymentDate.toISOString()}|${Math.round(row.amountPaid * 100)}`;
}

export function buildFeeUpsertOperations<TStudent extends { _id?: unknown; course?: string | null }>(
  rows: NormalizedFee[],
  context: { sessionId: string; syncBatchId: string; fileName: string; studentByCode: Map<string, TStudent> }
) {
  return rows.map((row) => {
    const student = context.studentByCode.get(row.stCode);
    const baseSet: Record<string, unknown> = {
      ...row.set,
      course: row.set.course || student?.course || null,
      sessionId: context.sessionId,
      syncBatchId: context.syncBatchId,
      sourceFile: context.fileName
    };
    if (student) {
      baseSet.studentId = student._id ?? null;
      baseSet.isMappedToStudent = true;
    }
    const legacyFilter = {
      stCode: row.stCode,
      mrNo: row.mrNo,
      paymentDate: row.paymentDate,
      amountPaid: row.amountPaid
    };
    return {
      updateOne: {
        filter: {
          $or: [
            { normalizedPaymentKey: row.normalizedPaymentKey },
            { stCode: row.stCode, normalizedMrNo: row.normalizedMrNo, financialYear: row.financialYear },
            legacyFilter
          ]
        },
        update: { $set: baseSet },
        upsert: true
      }
    };
  });
}

export function dedupeFeeRows(rows: RawFeeRow[]): { rows: RawFeeRow[]; conflicts: Array<{ stCode: string; rowNumber: number; primaryName: string; conflictingName: string }> } {
  const seen = new Map<string, RawFeeRow>();
  const conflicts: Array<{ stCode: string; rowNumber: number; primaryName: string; conflictingName: string }> = [];
  for (const row of rows) {
    const normalized = normalizeFeeRow(row);
    if (!normalized) continue;
    const key = feeKey(normalized);
    if (seen.has(key)) {
      conflicts.push({ stCode: normalized.stCode, rowNumber: Number(row.__row ?? 0), primaryName: String(normalized.set.studentNameClean ?? ""), conflictingName: String(normalized.set.rawStudentName ?? "") });
      continue;
    }
    seen.set(key, row);
  }
  return { rows: [...seen.values()], conflicts };
}
