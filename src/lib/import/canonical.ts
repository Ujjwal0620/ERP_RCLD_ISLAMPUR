export type Gender = "M" | "F" | "OTHER" | null;

export type SafeDateResult = {
  date: Date | null;
  invalid: boolean;
  raw: string;
};

const CURRENT_YEAR = new Date().getUTCFullYear();

/**
 * Canonical St_Code extractor shared by the CLI sync script and the live
 * import routes. Recovers broken Excel RIGHT() cells such as "_8061",
 * "RMA_5", "DAR_3", "TA_06" and "6\n500" (which otherwise collapses to
 * "6500" after whitespace stripping and lands on the wrong student).
 */
export function extractNormalizedStCode(rawCode: unknown, rawName: unknown = ""): string {
  const rawText = String(rawCode ?? "");
  // Broken cell: the real code survives only in the name suffix ("NAME_19056\n500").
  if (/\s/.test(rawText.trim())) {
    const fromName = String(rawName ?? "").normalize("NFKC").trim().match(/_([0-9]+)(?:\s|$)/);
    if (fromName) return fromName[1].replace(/^0+(?=\d)/, "");
  }
  const s = String(rawCode ?? "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF\u00A0\s]+/g, "")
    .trim()
    .replace(/\.0+$/, "");
  if (/^\d+$/.test(s)) return s.replace(/^0+(?=\d)/, "");
  const m1 = String(rawName ?? "").normalize("NFKC").trim().match(/_([0-9]+)(?:\s|$)/);
  if (m1) return m1[1].replace(/^0+(?=\d)/, "");
  const m2 = String(rawCode ?? "").match(/_([0-9]+)/);
  if (m2) return m2[1].replace(/^0+(?=\d)/, "");
  return "";
}

export function normalizeStCode(value: unknown): string {
  const text = String(value ?? "").trim().replace(/^\uFEFF/, "");
  if (!text || text.toLowerCase() === "nan" || text.toLowerCase() === "undefined" || text.toLowerCase() === "null") return "";
  const cleaned = text.replace(/\.0+$/, "").replace(/\s+/g, "").replace(/[^0-9A-Za-z/-]/g, "");
  return cleaned;
}

export function cleanStudentName(value: unknown, stCode?: string): string {
  let name = String(value ?? "").trim();
  if (stCode && name.endsWith(`_${stCode}`)) name = name.slice(0, -(stCode.length + 1));
  name = name.replace(/_\d+$/, "").replace(/[`"'<>]/g, "").replace(/\s+/g, " ").trim();
  return name;
}

export function normalizeGender(value: unknown): Gender {
  const raw = String(value ?? "").trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (!raw) return null;
  if (raw === "M" || raw === "MALE" || raw === "BOY") return "M";
  if (raw === "F" || raw === "FEMALE" || raw === "GIRL") return "F";
  if (raw === "O" || raw === "OTHER" || raw === "TRANSGENDER") return "OTHER";
  return null;
}

function twoDigitYear(year: number): number {
  if (year >= 100) return year;
  return year <= 30 ? 2000 + year : 1900 + year;
}

export function parseSafeDate(value: unknown): SafeDateResult {
  const raw = value == null ? "" : String(value).trim();
  if (!raw) return { date: null, invalid: false, raw };

  let date: Date | null = null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    date = new Date(value.getTime() + 5.5 * 60 * 60 * 1000);
  } else if (/^-?\d+(\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (serial > 20000 && serial < 80000) date = new Date(Math.round((serial - 25569) * 86400000));
  } else {
    const match = raw.match(/^(\d{1,4})[\/.-](\d{1,2})[\/.-](\d{1,4})$/);
    if (match) {
      const first = Number(match[1]);
      const second = Number(match[2]);
      const third = twoDigitYear(Number(match[3]));
      let day = first;
      let month = second;
      let year = third;
      if (first > 31) {
        year = twoDigitYear(first);
        month = second;
        day = third;
      }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) date = new Date(Date.UTC(year, month - 1, day, 12));
    }
    if (!date && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
      const parsed = new Date(`${raw.slice(0, 10)}T12:00:00Z`);
      if (!Number.isNaN(parsed.getTime())) date = parsed;
    }
    if (!date) {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) date = parsed;
    }
  }

  if (!date || Number.isNaN(date.getTime())) return { date: null, invalid: true, raw };
  const year = date.getUTCFullYear();
  if (year < 1950 || year > CURRENT_YEAR) return { date: null, invalid: true, raw };
  if (date.getUTCDate() > 31 || date.getUTCMonth() > 11) return { date: null, invalid: true, raw };
  return { date, invalid: false, raw };
}

export function parsePhones(value: unknown): { phones: string[]; primaryPhone: string | null; invalid: string[] } {
  const parts = String(value ?? "")
    .split(/[,;/\n|]+/)
    .map((part) => part.replace(/[^\d]/g, ""))
    .filter(Boolean);
  const phones: string[] = [];
  const invalid: string[] = [];
  for (const part of parts) {
    let digits = part;
    if (digits.length === 13 && digits.startsWith("91")) digits = digits.slice(2);
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    if (/^[6-9]\d{9}$/.test(digits)) {
      if (!phones.includes(digits)) phones.push(digits);
    } else if (digits.length >= 8) {
      invalid.push(digits);
    }
  }
  return { phones, primaryPhone: phones[0] ?? null, invalid };
}

export function normalizeFormNo(value: unknown): string {
  return String(value ?? "").trim().replace(/\.0+$/, "").replace(/[`'"]/g, "").trim();
}

export function normalizeAddress(value: unknown): string {
  return String(value ?? "")
    .replace(/\r/g, " ")
    .replace(/[\n\t]+/g, ", ")
    .replace(/[`'"]/g, "")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s{2,}/g, " ")
    .replace(/^,\s*/, "")
    .replace(/,\s*$/, "")
    .trim();
}

export function normalizeCourse(value: unknown): string {
  return String(value ?? "").trim().replace(/\s+/g, " ").replace(/[`'"]/g, "").toUpperCase();
}

export const REQUIRED_PROFILE_FIELDS = ["dob", "fatherName", "address", "primaryPhone", "qualification", "formNo", "gender"] as const;

export type QualityInput = {
  dob?: Date | null;
  fatherName?: string | null;
  address?: string | null;
  primaryPhone?: string | null;
  qualification?: string | null;
  formNo?: string | null;
  gender?: string | null;
  photoUrl?: string | null;
  hasPhoto?: boolean;
  feePaymentsCount?: number;
  dataIssues?: string[];
};

export function buildStudentQuality(input: QualityInput): { missingFields: string[]; dataIssues: string[]; isProfileComplete: boolean; hasFeesMapped: boolean } {
  const missingFields: string[] = [];
  if (!input.dob) missingFields.push("dob");
  if (!input.fatherName) missingFields.push("fatherName");
  if (!input.address) missingFields.push("address");
  if (!input.primaryPhone) missingFields.push("primaryPhone");
  if (!input.qualification) missingFields.push("qualification");
  if (!input.formNo) missingFields.push("formNo");
  if (!input.gender) missingFields.push("gender");
  if (!input.photoUrl && !input.hasPhoto) missingFields.push("photo");

  const dataIssues = [...new Set([...(input.dataIssues ?? [])])];
  const feePaymentsCount = input.feePaymentsCount ?? 0;
  if (feePaymentsCount === 0 && !dataIssues.includes("NO_FEES_MAPPED")) dataIssues.push("NO_FEES_MAPPED");
  const hasFeesMapped = feePaymentsCount > 0;
  const isProfileComplete = missingFields.filter((field) => field !== "photo").length === 0 && dataIssues.filter((issue) => issue !== "NO_FEES_MAPPED").length === 0;
  return { missingFields, dataIssues, isProfileComplete, hasFeesMapped };
}
