/**
 * Pure legacy workbook normalization and preview validation.
 * Parsing and committing are deliberately separate; raw values are retained.
 */
import { extractNormalizedStCode } from "@/lib/import/canonical";

export type LegacyStudentRow = {
  St_Code?: unknown; St_Name?: unknown; D_O_B?: unknown; Sex?: unknown;
  St_Father?: unknown; Address?: unknown; Ph_no?: unknown; Qualification?: unknown;
  Form_no?: unknown; D_O_A?: unknown; Course?: unknown;
};
export type ImportIssue = { row: number; field: string; code: string; message: string; severity: "ERROR" | "WARNING" };
export type ParsedAddress = { raw: string; wardVillage: string; postOffice: string; policeStation: string; district: string; pinCode: string };
export type StudentPreviewRow = {
  sourceRow: number; raw: LegacyStudentRow; registrationCode: string; formNumber: string;
  fullName: string; fatherName: string; dateOfBirth: string; admissionDate: string;
  gender: "M" | "F" | "UNSPECIFIED"; phoneNumbers: string[]; mobileNumber: string;
  guardianContactNumber: string; address: string; parsedAddress: ParsedAddress;
  qualification: string; courseLabel: string; issues: ImportIssue[];
};
const text = (value: unknown): string => value === null || value === undefined ? "" : String(value).trim();

export function normalizeLegacyCode(value: unknown, rawName: unknown = ""): string {
  return extractNormalizedStCode(value, rawName);
}
export function cleanLegacyName(value: unknown, registrationCode?: unknown): string {
  void registrationCode;
  return text(value).replace(/_\d+\s*$/, "").trim().replace(/\s+/g, " ");
}
function normalizeForm(value: unknown): string { return text(value).replace(/\s+/g, "").toUpperCase(); }
function excelDate(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000).toISOString().slice(0, 10);
  }
  const raw = text(value);
  if (!raw) return "";
  const dmy = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const year = Number(dmy[3].length === 2 ? "20" + dmy[3] : dmy[3]);
    const month = Number(dmy[2]) - 1;
    const day = Number(dmy[1]);
    const date = new Date(Date.UTC(year, month, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : "";
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}
function normalizeGender(value: unknown): "M" | "F" | "UNSPECIFIED" {
  const normalized = text(value).toLowerCase();
  if (["m", "male", "man"].includes(normalized)) return "M";
  if (["f", "female", "woman"].includes(normalized)) return "F";
  return "UNSPECIFIED";
}
export function extractIndianMobiles(value: unknown): { valid: string[]; invalid: string[] } {
  const parts = text(value).split(/[;,/|]+/).map(part => part.replace(/\D/g, "")).filter(Boolean);
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of parts) {
    const mobile = part.length === 12 && part.startsWith("91") ? part.slice(2) : part;
    if (/^[6-9]\d{9}$/.test(mobile)) { if (!valid.includes(mobile)) valid.push(mobile); }
    else invalid.push(part);
  }
  return { valid, invalid };
}
export function parseLegacyAddress(value: unknown): ParsedAddress {
  const raw = text(value).replace(/\r/g, "");
  const result: ParsedAddress = { raw, wardVillage: "", postOffice: "", policeStation: "", district: "", pinCode: "" };
  const lines = raw.split(/\n|[,;]+/).map(line => line.trim()).filter(Boolean);
  for (const line of lines) {
    const clean = line.replace(/^(VILL(?:AGE)?|WARD|TOWN|PO|P\.O\.|POST OFFICE|PS|P\.S\.|POLICE STATION|DIST|DISTRICT)\s*[:.-]?\s*/i, "").trim();
    if (/^(VILL|VILLAGE|WARD|TOWN)\b/i.test(line)) result.wardVillage = clean;
    else if (/^(PO|P\.O\.|POST OFFICE)\b/i.test(line)) result.postOffice = clean;
    else if (/^(PS|P\.S\.|POLICE STATION)\b/i.test(line)) result.policeStation = clean;
    else if (/^(DIST|DISTRICT)\b/i.test(line)) result.district = clean;
    else if (!result.wardVillage && !/^\d{6}$/.test(line)) result.wardVillage = line;
  }
  const capture=(pattern:RegExp)=>{const match=raw.match(pattern);return match?.[1]?.trim().replace(/[;,]+$/,"")||"";};
  result.wardVillage=capture(/(?:VILL(?:AGE)?|WARD|TOWN)\s*[:.-]?\s*([^\n,;]+)/i)||result.wardVillage;
  result.postOffice=capture(/(?:P\.?O\.?|POST OFFICE)\s*[:.-]?\s*([^\n,;]+?)(?=\s+(?:P\.?S\.?|POLICE STATION|DIST\.?|DISTRICT)\b|[,;\n]|$)/i)||result.postOffice;
  result.policeStation=capture(/(?:P\.?S\.?|POLICE STATION)\s*[:.-]?\s*([^\n,;]+?)(?=\s+(?:DIST\.?|DISTRICT)\b|[,;\n]|$)/i)||result.policeStation;
  result.district=capture(/(?:DIST\.?|DISTRICT)\s*[:.-]?\s*([^\n,;]+)/i)||result.district;
  const pin = raw.match(/\b\d{6}\b/);
  if (pin) result.pinCode = pin[0];
  return result;
}
export function financialYearForDate(value: unknown): string {
  const date = excelDate(value);
  if (!date) return "";
  const year = Number(date.slice(0, 4));
  const start = Number(date.slice(5, 7)) >= 4 ? year : year - 1;
  return String(start) + "-" + String(start + 1);
}
/**
 * MR numbers reset every financial year, so the year is part of the key.
 * Never deduplicate on mrNo alone.
 */
export function paymentDeduplicationKey(input: { studentCode: unknown; receiptNo: unknown; paymentDate: unknown; amount: unknown }): string {
  void input.amount;
  const financialYear = financialYearForDate(input.paymentDate);
  const normalizedMrNo = text(input.receiptNo).replace(/\.0$/, "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return `${normalizeLegacyCode(input.studentCode)}|${normalizedMrNo}|${financialYear}`;
}
export function courseFeeForLegacyLabel(value: unknown): { courseCode: string; totalFeePaise: number | null } {
  const label = text(value).toUpperCase().replace(/\s+/g, " ").replace(/_/g, "-");
  if (/^(SM-I|SM-II|SC-I)$/.test(label)) return { courseCode: "CODING_FOR_KIDS", totalFeePaise: 350000 };
  if (/^(SM-III|SM-IV)$/.test(label)) return { courseCode: "CODING_FOR_KIDS", totalFeePaise: 360000 };
  if (/^(SM-V|SM-VI)$/.test(label)) return { courseCode: "CODING_FOR_KIDS", totalFeePaise: 370000 };
  if (label.includes("ROBOTICS")) return { courseCode: "ROBOTICS", totalFeePaise: 1300000 };
  if (/^DOM-(III|V|VI|VII|VIII|IX)$/.test(label)) return { courseCode: "DOM", totalFeePaise: 900000 };
  if (label.endsWith("-FREE") || label === "SL FREE") return { courseCode: label, totalFeePaise: 0 };
  if (/^DCST(?:-|$)/.test(label)) return { courseCode: "DCST", totalFeePaise: 1400000 };
  if (/^DCAP(?:-|$)/.test(label)) return { courseCode: "DCAP", totalFeePaise: 1650000 };
  if (/^DCA(?:-|$)/.test(label)) return { courseCode: "DCA", totalFeePaise: 450000 };
  if (/^ADCA(?:-|$)/.test(label)) return { courseCode: "ADCA", totalFeePaise: 600000 };
  if (/^CCA(?:-|$)/.test(label)) return { courseCode: "CCA", totalFeePaise: 250000 };
  if (/^CCC(?:-|$)/.test(label)) return { courseCode: "CCC", totalFeePaise: 500000 };
  if (/^CAO(?:-|$)/.test(label)) return { courseCode: "CAO", totalFeePaise: 550000 };
  if (/^DWPD(?:-|$)/.test(label)) return { courseCode: "DWPD", totalFeePaise: 1200000 };
  if (/^DHNT(?:-|$)/.test(label)) return { courseCode: "DHNT", totalFeePaise: 2090000 };
  return { courseCode: label || "Previous Course (Legacy)", totalFeePaise: null };
}
export function previewLegacyStudents(rows: LegacyStudentRow[]): StudentPreviewRow[] {
  const previews = rows.map((raw, index): StudentPreviewRow => {
    const issues: ImportIssue[] = [];
    const dateOfBirth = excelDate(raw.D_O_B);
    const admissionDate = excelDate(raw.D_O_A);
    const phones = extractIndianMobiles(raw.Ph_no);
    const registrationCode = normalizeLegacyCode(raw.St_Code, raw.St_Name);
    const parsedAddress = parseLegacyAddress(raw.Address);
    if (!registrationCode) issues.push({ row: index + 2, field: "St_Code", code: "MISSING_REGISTRATION_CODE", message: "Registration code is blank.", severity: "WARNING" });
    if (!cleanLegacyName(raw.St_Name, raw.St_Code)) issues.push({ row: index + 2, field: "St_Name", code: "MISSING_NAME", message: "Student name is blank.", severity: "ERROR" });
    if (raw.D_O_B !== undefined && text(raw.D_O_B) && !dateOfBirth) issues.push({ row: index + 2, field: "D_O_B", code: "INVALID_DOB", message: "Date of birth could not be interpreted.", severity: "ERROR" });
    if (dateOfBirth && (dateOfBirth < "1900-01-01" || dateOfBirth > new Date().toISOString().slice(0, 10))) issues.push({ row: index + 2, field: "D_O_B", code: "DOB_OUT_OF_RANGE", message: "Date of birth is outside the permitted range.", severity: "ERROR" });
    if (dateOfBirth && admissionDate && dateOfBirth > admissionDate) issues.push({ row: index + 2, field: "D_O_B", code: "DOB_AFTER_ADMISSION", message: "Date of birth is later than admission date.", severity: "ERROR" });
    if (phones.invalid.length) issues.push({ row: index + 2, field: "Ph_no", code: "INVALID_PHONE", message: "Unrecognized phone values: " + phones.invalid.join(", ") + ".", severity: "WARNING" });
    return {
      sourceRow: index + 2, raw, registrationCode, formNumber: normalizeForm(raw.Form_no),
      fullName: cleanLegacyName(raw.St_Name, raw.St_Code), fatherName: text(raw.St_Father),
      dateOfBirth, admissionDate, gender: normalizeGender(raw.Sex), phoneNumbers: phones.valid,
      mobileNumber: phones.valid[0] ?? "", guardianContactNumber: phones.valid[1] ?? "",
      address: text(raw.Address), parsedAddress, qualification: text(raw.Qualification), courseLabel: text(raw.Course), issues
    };
  });
  const codeRows = new Map<string, number[]>();
  const formRows = new Map<string, number[]>();
  for (const row of previews) {
    if (row.registrationCode) codeRows.set(row.registrationCode, [...(codeRows.get(row.registrationCode) ?? []), row.sourceRow]);
    if (row.formNumber) formRows.set(row.formNumber, [...(formRows.get(row.formNumber) ?? []), row.sourceRow]);
  }
  for (const row of previews) {
    const codeMatches = row.registrationCode ? codeRows.get(row.registrationCode) ?? [] : [];
    const formMatches = row.formNumber ? formRows.get(row.formNumber) ?? [] : [];
    if (codeMatches.length > 1) row.issues.push({ row: row.sourceRow, field: "St_Code", code: "DUPLICATE_REGISTRATION_CODE", message: "Registration code also appears on source rows " + codeMatches.filter(n => n !== row.sourceRow).join(", ") + ".", severity: "ERROR" });
    if (formMatches.length > 1) row.issues.push({ row: row.sourceRow, field: "Form_no", code: "DUPLICATE_FORM_NUMBER", message: "Form number also appears on source rows " + formMatches.filter(n => n !== row.sourceRow).join(", ") + ".", severity: "WARNING" });
  }
  return previews;
}
