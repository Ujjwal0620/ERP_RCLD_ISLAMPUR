/**
 * Central course fee rules for RCLD Islampur.
 *
 * All amounts are in RUPEES. Preserve the official fee schedules exactly.
 * The two-bucket model separates the Course Fee (which reduces the course
 * balance due) from Institute-only extra charges (which never reduce it).
 */

export type FeeBucket = "COURSE_FEE" | "INSTITUTE_EXTRA";

export type FeePurpose =
  | "Admission Fee"
  | "Installment"
  | "Course Fee"
  | "Tuition Fee"
  | "Registration Fee"
  | "ID Card Fee"
  | "Late Fine"
  | "Lab Charge"
  | "Exam Fee"
  | "Kits"
  | "Certificate Correction"
  | "Other";

export const COURSE_FEE_PURPOSES: FeePurpose[] = [
  "Admission Fee",
  "Installment",
  "Course Fee",
  "Tuition Fee",
];

export const INSTITUTE_EXTRA_PURPOSES: FeePurpose[] = [
  "Registration Fee",
  "ID Card Fee",
  "Late Fine",
  "Lab Charge",
  "Exam Fee",
  "Kits",
  "Certificate Correction",
  "Other",
];

export const ALL_FEE_PURPOSES: FeePurpose[] = [
  ...COURSE_FEE_PURPOSES,
  ...INSTITUTE_EXTRA_PURPOSES,
];

const normalizePurpose = (value: unknown): string =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");

const PURPOSE_BUCKET: Record<string, FeeBucket> = {
  "admission fee": "COURSE_FEE",
  admission: "COURSE_FEE",
  installment: "COURSE_FEE",
  "course fee": "COURSE_FEE",
  "tuition fee": "COURSE_FEE",
  "registration fee": "INSTITUTE_EXTRA",
  registration: "INSTITUTE_EXTRA",
  "id card fee": "INSTITUTE_EXTRA",
  "id card": "INSTITUTE_EXTRA",
  idcard: "INSTITUTE_EXTRA",
  "late fine": "INSTITUTE_EXTRA",
  "late fee": "INSTITUTE_EXTRA",
  "lab charge": "INSTITUTE_EXTRA",
  "lab fee": "INSTITUTE_EXTRA",
  "exam fee": "INSTITUTE_EXTRA",
  exam: "INSTITUTE_EXTRA",
  kits: "INSTITUTE_EXTRA",
  kit: "INSTITUTE_EXTRA",
  "certificate correction": "INSTITUTE_EXTRA",
  certificate: "INSTITUTE_EXTRA",
  correction: "INSTITUTE_EXTRA",
  other: "INSTITUTE_EXTRA",
  others: "INSTITUTE_EXTRA",
  misc: "INSTITUTE_EXTRA",
};

/** Canonical purpose label used by receipts and the API. */
export function canonicalPurpose(value: unknown): FeePurpose {
  const normalized = normalizePurpose(value);
  const map: Record<string, FeePurpose> = {
    "admission fee": "Admission Fee",
    admission: "Admission Fee",
    installment: "Installment",
    "course fee": "Course Fee",
    "tuition fee": "Tuition Fee",
    "registration fee": "Registration Fee",
    registration: "Registration Fee",
    "id card fee": "ID Card Fee",
    "id card": "ID Card Fee",
    idcard: "ID Card Fee",
    "late fine": "Late Fine",
    "late fee": "Late Fine",
    "lab charge": "Lab Charge",
    "lab fee": "Lab Charge",
    "exam fee": "Exam Fee",
    exam: "Exam Fee",
    kits: "Kits",
    kit: "Kits",
    "certificate correction": "Certificate Correction",
    certificate: "Certificate Correction",
    correction: "Certificate Correction",
    other: "Other",
    others: "Other",
    misc: "Other",
  };
  return map[normalized] ?? "Other";
}

export function resolveFeeBucket(value: unknown): FeeBucket {
  const normalized = normalizePurpose(value);
  return PURPOSE_BUCKET[normalized] ?? "INSTITUTE_EXTRA";
}

export function isCourseFeePurpose(value: unknown): boolean {
  return resolveFeeBucket(value) === "COURSE_FEE";
}

export type InstallmentTemplate = {
  label: string;
  monthIndex: number;
  amount: number;
};

export type CourseFeeRule = {
  code: string;
  label: string;
  admissionFee: number;
  installmentCount: number;
  installmentAmount: number;
  totalFee: number;
  installments: InstallmentTemplate[];
  notes?: string;
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function installmentLabel(startMonth: number, index: number): string {
  const month = (startMonth + index) % 12;
  return `Installment ${index + 1} · ${MONTH_NAMES[month]}`;
}

function makeRule(
  code: string,
  label: string,
  admissionFee: number,
  installmentCount: number,
  installmentAmount: number,
  notes?: string,
): CourseFeeRule {
  const installments: InstallmentTemplate[] = [];
  for (let index = 0; index < installmentCount; index += 1) {
    installments.push({
      label: `Installment ${index + 1}`,
      monthIndex: index,
      amount: installmentAmount,
    });
  }
  const gross = admissionFee + installmentCount * installmentAmount;
  return {
    code,
    label,
    admissionFee,
    installmentCount,
    installmentAmount,
    totalFee: gross,
    installments,
    notes,
  };
}

/**
 * Official gross fee schedules. `totalFee` = admission + all installments.
 */
export const COURSE_FEE_RULES: Record<string, CourseFeeRule> = {
  "SM-I": makeRule("SM-I", "SM-I", 500, 6, 500),
  "SM-II": makeRule("SM-II", "SM-II", 500, 6, 500),
  "SM-III": makeRule("SM-III", "SM-III", 600, 6, 500),
  "SM-IV": makeRule("SM-IV", "SM-IV", 600, 6, 500),
  "SM-V": makeRule("SM-V", "SM-V", 700, 6, 500),
  "SM-VI": makeRule("SM-VI", "SM-VI", 700, 6, 500),
  ROBOTICS: makeRule("ROBOTICS", "ROBOTICS", 1000, 12, 1000),
  "DOM-III": makeRule("DOM-III", "DOM-III", 0, 15, 600, "Admission included"),
  "DOM-V": makeRule("DOM-V", "DOM-V", 0, 15, 600, "Admission included"),
  "DOM-VI": makeRule("DOM-VI", "DOM-VI", 0, 15, 600, "Admission included"),
  "DOM-VII": makeRule("DOM-VII", "DOM-VII", 0, 15, 600, "Admission included"),
  "DOM-VIII": makeRule("DOM-VIII", "DOM-VIII", 0, 15, 600, "Admission included"),
  "DOM-IX": makeRule("DOM-IX", "DOM-IX", 0, 15, 600, "Admission included"),
  "SC-I": makeRule("SC-I", "SC-I", 0, 0, 0, "Resolve from Course master"),
  CCA: makeRule("CCA", "CCA", 0, 0, 0),
  DCA: makeRule("DCA", "DCA", 0, 0, 0),
  ADCA: makeRule("ADCA", "ADCA", 0, 0, 0),
  CCC: makeRule("CCC", "CCC", 0, 0, 0),
  CAO: makeRule("CAO", "CAO", 0, 0, 0),
  DWPD: makeRule("DWPD", "DWPD", 0, 0, 0),
  DOM: makeRule("DOM", "DOM", 0, 0, 0),
  DCST: makeRule("DCST", "DCST", 0, 0, 0),
  DCAP: makeRule("DCAP", "DCAP", 0, 0, 0),
  DHNT: makeRule("DHNT", "DHNT", 0, 0, 0),
  KIDS: makeRule("KIDS", "KIDS", 0, 0, 0),
};

/** Standard flat course totals (rupees) used when the Course master is absent. */
export const STANDARD_COURSE_TOTALS: Record<string, number> = {
  CCA: 2500,
  DCA: 4500,
  ADCA: 6000,
  CCC: 5000,
  CAO: 5500,
  DWPD: 12000,
  DOM: 9000,
  DCST: 14000,
  DCAP: 16500,
  DHNT: 20900,
  KIDS: 24600,
};

function normalizeLabel(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ")
    .replace(/_/g, "-");
}

/**
 * Resolve a fee rule from a legacy course label (e.g. "SM-II", "ROBOTICS 1st yr").
 * Returns null when the label is unknown.
 */
export function resolveCourseFeeRule(
  value: unknown,
): CourseFeeRule | null {
  const label = normalizeLabel(value);
  if (!label) return null;

  // Exact match first.
  if (COURSE_FEE_RULES[label]) return COURSE_FEE_RULES[label];

  // SM / SC family.
  const sm = label.match(/^SM[\s-]*(I{1,3}|IV|V|VI)$/);
  if (sm) {
    const key = `SM-${sm[1]}`;
    if (COURSE_FEE_RULES[key]) return COURSE_FEE_RULES[key];
  }
  const sc = label.match(/^SC[\s-]*(I{1,3}|IV|V|VI)$/);
  if (sc) {
    const key = `SC-${sc[1]}`;
    if (COURSE_FEE_RULES[key]) return COURSE_FEE_RULES[key];
  }

  // DOM variants, tolerate suffix like "DOM-III (A)".
  const dom = label.match(/^DOM[\s-]*(III|V|VI|VII|VIII|IX)\b/);
  if (dom) {
    const key = `DOM-${dom[1]}`;
    if (COURSE_FEE_RULES[key]) return COURSE_FEE_RULES[key];
  }
  if (/^DOM\b/.test(label)) return COURSE_FEE_RULES.DOM;

  if (label.includes("ROBOT")) return COURSE_FEE_RULES.ROBOTICS;
  if (/^DCST\b/.test(label)) return COURSE_FEE_RULES.DCST;
  if (/^DCAP\b/.test(label)) return COURSE_FEE_RULES.DCAP;
  if (/^ADCA\b/.test(label)) return COURSE_FEE_RULES.ADCA;
  if (/^DCA\b/.test(label)) return COURSE_FEE_RULES.DCA;
  if (/^CCA\b/.test(label)) return COURSE_FEE_RULES.CCA;
  if (/^CCC\b/.test(label)) return COURSE_FEE_RULES.CCC;
  if (/^CAO\b/.test(label)) return COURSE_FEE_RULES.CAO;
  if (/^DWPD\b/.test(label)) return COURSE_FEE_RULES.DWPD;
  if (/^DHNT\b/.test(label)) return COURSE_FEE_RULES.DHNT;
  if (/^KIDS\b/.test(label)) return COURSE_FEE_RULES.KIDS;

  return null;
}

/**
 * Full course fee resolution combining the legacy schedule with the Course
 * master fallback. `masterTotal` should be the configured rupee fee, if any.
 */
export function resolveCourseFee(
  label: unknown,
  masterTotal?: number | null,
): CourseFeeRule {
  const rule = resolveCourseFeeRule(label);
  const normalized = normalizeLabel(label);
  const configured =
    masterTotal != null && Number.isFinite(masterTotal) && masterTotal > 0
      ? Number(masterTotal)
      : STANDARD_COURSE_TOTALS[normalized] ?? STANDARD_COURSE_TOTALS[normalized.replace(/-.*$/, "")] ?? 0;

  if (rule && rule.totalFee > 0) {
    return { ...rule, totalFee: configured > 0 ? configured : rule.totalFee };
  }
  if (rule) {
    return { ...rule, totalFee: configured > 0 ? configured : rule.totalFee };
  }
  return {
    code: normalized || "UNKNOWN",
    label: String(label ?? "").trim() || "Course",
    admissionFee: 0,
    installmentCount: 0,
    installmentAmount: 0,
    totalFee: configured,
    installments: [],
  };
}
