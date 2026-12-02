import { financialYearForIstDate, istDateKey } from "@/lib/ist-date";
import { buildStudentQuality, cleanStudentName, extractNormalizedStCode, normalizeAddress, normalizeCourse, normalizeFormNo, normalizeGender, parsePhones, parseSafeDate } from "@/lib/import/canonical";

export type RawStudentRow = Record<string, unknown> & { __row?: number };
export type RawFeeRow = Record<string, unknown> & { __row?: number };

export type NormalizedStudent = {
  stCode: string;
  set: Record<string, unknown>;
  issues: string[];
  warnings: string[];
};

export type NormalizedFee = {
  stCode: string;
  mrNo: string;
  normalizedMrNo: string;
  normalizedPaymentKey: string;
  financialYear: string;
  paymentDate: Date;
  amountPaid: number;
  feeBucket: "COURSE_FEE" | "INSTITUTE_EXTRA";
  items: Array<{ purpose: string; amount: number; feeBucket: "COURSE_FEE" | "INSTITUTE_EXTRA" }>;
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

export function normalizeFeeRow(row: RawFeeRow): NormalizedFee | null {
  const stCode = extractNormalizedStCode(value(row, "St_Code", "stCode", "regnNo"), value(row, "St_Name", "name"));
  const mrNo = String(value(row, "MR_No", "mrNo", "receiptNo") ?? "").trim().replace(/\.0+$/, "");
  const normalizedMrNo = normalizeMrNo(mrNo);
  const amountPaid = Number(String(value(row, "Amt_Paid", "amountPaid", "amount") ?? "").replace(/[,₹\s]/g, ""));
  const payment = parseSafeDate(value(row, "D_O_P", "paymentDate", "dateOfPayment"));
  const warnings: string[] = [];
  if (!stCode) warnings.push("MISSING_CODE");
  if (!mrNo) warnings.push("MISSING_MR_NO");
  if (!Number.isFinite(amountPaid) || amountPaid <= 0) warnings.push("INVALID_AMOUNT");
  if (!payment.date) warnings.push("INVALID_PAYMENT_DATE");
  // Course is intentionally not required: fee sheets leave it blank and the
  // student's own course is inherited. D_O_P < D_O_A is not an error either.
  if (warnings.length) return null;

  const rawStudentName = String(value(row, "St_Name", "name") ?? "").trim();
  const studentNameClean = String(value(row, "St_Name_cr", "studentNameClean") ?? "").trim() || cleanStudentName(rawStudentName, stCode);
  const course = String(value(row, "Course", "course") ?? "").trim() || null;
  const feeBucket = "COURSE_FEE" as const;
  const items = [{ purpose: "Installment", amount: amountPaid, feeBucket }];
  const financialYear = financialYearForPaymentDate(payment.date as Date);
  // MR numbers reset every financial year, so the year must be part of the key.
  const normalizedPaymentKey = `${stCode}|${normalizedMrNo}|${financialYear}`;

  return {
    stCode,
    mrNo,
    normalizedMrNo,
    normalizedPaymentKey,
    financialYear,
    paymentDate: payment.date as Date,
    amountPaid,
    feeBucket,
    items,
    warnings,
    set: {
      stCode,
      normalizedStCode: stCode,
      mrNo,
      normalizedMrNo,
      normalizedPaymentKey,
      financialYear,
      paymentDate: payment.date,
      paymentDateKey: istDateKey(payment.date),
      amountPaid,
      amtPaid: amountPaid,
      totalAmount: amountPaid,
      feeBucket,
      admissionFee: 0,
      installmentFee: amountPaid,
      mainFeeTotal: amountPaid,
      otherFees: {
        registrationFee: 0,
        labCharge: 0,
        lateFine: 0,
        idCard: 0,
        examFee: 0,
        kits: 0,
        certificateCorrection: 0,
        legacyOther: 0
      },
      otherFeesTotal: 0,
      lateFinePaid: 0,
      items,
      breakup: { admissionFee: 0, installment: amountPaid, registrationFee: 0, idCardFee: 0, lateFine: 0, labCharge: 0, other: 0 },
      studentNameClean,
      rawStudentName,
      course,
      source: "EXCEL_IMPORT",
      sourceRow: Number(row.__row ?? 0)
    }
  };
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
