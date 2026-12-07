import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import Employee from "@/models/Employee";
import EmployeeCounter from "@/models/EmployeeCounter";
import {
  BLOOD_GROUPS,
  EMPLOYMENT_TYPES,
  GENDERS,
  MARITAL_STATUSES,
  PAYMENT_MODES,
  SALARY_STRUCTURE_TYPES,
  cleanDigits,
  cleanFile,
  cleanFiles,
  cleanLower,
  cleanString,
  cleanStringArray,
  cleanUpper,
  formatEmployeeId,
  isValidAadhaar,
  isValidEmail,
  isValidIfsc,
  isValidIndianMobile,
  isValidPan,
  isValidPinCode,
  maskAadhaar,
  normalizeEnum,
  parseBoolean,
  parseDateInput,
  parseNumber,
  parseSalaryLines,
  parseYear,
  type EmployeePayload,
  type SalaryLine,
} from "@/lib/employee";

export type EmployeeIssue = { field: string; message: string; severity: "error" | "warning" };

export type NormalizedEmployee = {
  employeeId?: string;
  profilePhoto: { url: string; publicId: string; fileName: string };
  fullName: string;
  fatherOrSpouseName: string;
  dob: Date | null;
  gender: "" | "Male" | "Female" | "Other";
  bloodGroup: "" | "A+" | "A-" | "B+" | "B-" | "O+" | "O-" | "AB+" | "AB-";
  maritalStatus: "" | "Single" | "Married" | "Other";
  primaryMobile: string;
  alternateMobile: string;
  personalEmail: string;
  presentAddress: { street: string; city: string; state: string; pinCode: string };
  permanentAddress: { sameAsPresent: boolean; street: string; city: string; state: string; pinCode: string };
  emergencyContact: { name: string; relation: string; phone: string };
  dateOfJoining: Date | null;
  employmentType: "" | "Full-Time" | "Part-Time" | "Visiting / Guest" | "Contract" | "Intern";
  department: string;
  designation: string;
  assignedSkills: string[];
  shiftTimings: string;
  reportingManager: string;
  status: "Active" | "Probation" | "On Leave" | "Resigned" | "Terminated";
  relievingDate: Date | null;
  highestQualification: string;
  specialization: string;
  universityOrBoard: string;
  passingYear: number | null;
  priorExperience: string;
  previousOrganisation: string;
  salaryStructureType: "" | "Fixed Monthly" | "Per-Hour / Per-Class" | "Base + Incentive";
  basicSalary: number;
  allowances: SalaryLine[];
  deductions: SalaryLine[];
  paymentMode: "" | "Bank Transfer (NEFT/IMPS)" | "UPI" | "Cash" | "Cheque";
  bankDetails: { accountHolderName: string; bankNameAndBranch: string; accountNumber: string; ifscCode: string; upiId: string };
  aadhaarNumber: string;
  panNumber: string;
  documents: {
    aadhaarCopy: { url: string; publicId: string; fileName: string };
    panCopy: { url: string; publicId: string; fileName: string };
    resume: { url: string; publicId: string; fileName: string };
    qualificationCertificates: { url: string; publicId: string; fileName: string }[];
    appointmentLetter: { url: string; publicId: string; fileName: string };
  };
  portalAccess: { enabled: boolean; loginEmail: string; role: string; passwordHash?: string; passwordPlain?: string };
};

const EMPLOYEE_STATUS_VALUES = ["Active", "Probation", "On Leave", "Resigned", "Terminated"] as const;

function pick(source: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null && String(source[key]).trim() !== "") return source[key];
  }
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) return source[key];
  }
  return undefined;
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function normalizeEmployeePayload(input: EmployeePayload, options?: { allowPartial?: boolean; existing?: Record<string, unknown> | null }) {
  const body = input ?? {};
  const existing = options?.existing ?? null;
  const issues: EmployeeIssue[] = [];

  const presentAddressRaw = objectValue(body.presentAddress);
  const permanentAddressRaw = objectValue(body.permanentAddress);
  const emergencyRaw = objectValue(body.emergencyContact);
  const bankRaw = objectValue(body.bankDetails);
  const docsRaw = objectValue(body.documents);
  const portalRaw = objectValue(body.portalAccess);

  const sameAsPresent = parseBoolean(pick({ ...permanentAddressRaw, sameAsPresent: permanentAddressRaw.sameAsPresent }, ["sameAsPresent"]) ?? permanentAddressRaw.sameAsPresent);
  const presentAddress = {
    street: cleanString(pick({ ...body, ...presentAddressRaw }, ["presentStreet", "street", "presentAddressLine", "address"]), 300),
    city: cleanString(pick({ ...body, ...presentAddressRaw }, ["presentCity", "city"]), 120),
    state: cleanString(pick({ ...body, ...presentAddressRaw }, ["presentState", "state"]), 120),
    pinCode: cleanDigits(pick({ ...body, ...presentAddressRaw }, ["presentPinCode", "pinCode", "pincode"]), 6),
  };

  const permanentAddress = {
    sameAsPresent,
    street: cleanString(pick({ ...body, ...permanentAddressRaw }, ["permanentStreet", "street", "permanentAddressLine"]), 300),
    city: cleanString(pick({ ...body, ...permanentAddressRaw }, ["permanentCity", "city"]), 120),
    state: cleanString(pick({ ...body, ...permanentAddressRaw }, ["permanentState", "state"]), 120),
    pinCode: cleanDigits(pick({ ...body, ...permanentAddressRaw }, ["permanentPinCode", "pinCode", "pincode"]), 6),
  };
  if (permanentAddress.sameAsPresent) {
    permanentAddress.street = presentAddress.street;
    permanentAddress.city = presentAddress.city;
    permanentAddress.state = presentAddress.state;
    permanentAddress.pinCode = presentAddress.pinCode;
  }

  const statusRaw = cleanString(pick(body, ["status"]), 40);
  const normalizedStatus = (normalizeEnum(statusRaw, EMPLOYEE_STATUS_VALUES) || cleanString(existing?.status, 40) || "Active") as NormalizedEmployee["status"];

  const data: NormalizedEmployee = {
    employeeId: cleanUpper(pick(body, ["employeeId", "Employee ID", "employeeCode", "empId"]), 40) || undefined,
    profilePhoto: cleanFile(pick(body, ["profilePhoto", "photo"]) ?? existing?.profilePhoto),
    fullName: cleanString(pick(body, ["fullName", "name", "Full Name", "employeeName"]), 160),
    fatherOrSpouseName: cleanString(pick(body, ["fatherOrSpouseName", "fatherName", "spouseName", "Father/Spouse Name"]), 160),
    dob: parseDateInput(pick(body, ["dob", "dateOfBirth", "DOB"])),
    gender: (normalizeEnum(pick(body, ["gender", "Gender"]), GENDERS) || "") as NormalizedEmployee["gender"],
    bloodGroup: (normalizeEnum(pick(body, ["bloodGroup", "Blood Group"]), BLOOD_GROUPS) || "") as NormalizedEmployee["bloodGroup"],
    maritalStatus: (normalizeEnum(pick(body, ["maritalStatus", "Marital Status"]), MARITAL_STATUSES) || "") as NormalizedEmployee["maritalStatus"],

    primaryMobile: cleanDigits(pick(body, ["primaryMobile", "mobile", "phone", "Primary Mobile", "contactNumber"]), 10),
    alternateMobile: cleanDigits(pick(body, ["alternateMobile", "alternatePhone", "Alternate Mobile"]), 10),
    personalEmail: cleanLower(pick(body, ["personalEmail", "email", "Email"]), 320),
    presentAddress,
    permanentAddress,
    emergencyContact: {
      name: cleanString(pick({ ...body, ...emergencyRaw }, ["emergencyContactName", "name"]), 160),
      relation: cleanString(pick({ ...body, ...emergencyRaw }, ["emergencyContactRelation", "relation"]), 80),
      phone: cleanDigits(pick({ ...body, ...emergencyRaw }, ["emergencyContactPhone", "phone"]), 10),
    },

    dateOfJoining: parseDateInput(pick(body, ["dateOfJoining", "joiningDate", "DOJ"])),
    employmentType: (normalizeEnum(pick(body, ["employmentType", "Employment Type"]), EMPLOYMENT_TYPES) || "") as NormalizedEmployee["employmentType"],
    department: cleanString(pick(body, ["department", "Department"]), 120),
    designation: cleanString(pick(body, ["designation", "Designation", "roleTitle"]), 120),
    assignedSkills: cleanStringArray(pick(body, ["assignedSkills", "skills", "Assigned Skills"]), 50),
    shiftTimings: cleanString(pick(body, ["shiftTimings", "shift", "Shift Timings"]), 120),
    reportingManager: cleanString(pick(body, ["reportingManager", "manager", "Reporting Manager"]), 160),
    status: normalizedStatus,
    relievingDate: parseDateInput(pick(body, ["relievingDate", "Relieving Date"])),

    highestQualification: cleanString(pick(body, ["highestQualification", "qualification", "Highest Qualification"]), 160),
    specialization: cleanString(pick(body, ["specialization", "Specialization"]), 160),
    universityOrBoard: cleanString(pick(body, ["universityOrBoard", "university", "board", "University/Board"]), 160),
    passingYear: parseYear(pick(body, ["passingYear", "Passing Year"])),
    priorExperience: cleanString(pick(body, ["priorExperience", "experience", "Prior Experience"]), 80),
    previousOrganisation: cleanString(pick(body, ["previousOrganisation", "previousOrganization", "Previous Organisation"]), 160),

    salaryStructureType: (normalizeEnum(pick(body, ["salaryStructureType", "Salary Structure Type"]), SALARY_STRUCTURE_TYPES) || "") as NormalizedEmployee["salaryStructureType"],
    basicSalary: parseNumber(pick(body, ["basicSalary", "Basic Salary"])),
    allowances: parseSalaryLines(pick(body, ["allowances", "Allowances"])),
    deductions: parseSalaryLines(pick(body, ["deductions", "Deductions"])),
    paymentMode: (normalizeEnum(pick(body, ["paymentMode", "Payment Mode"]), PAYMENT_MODES) || "") as NormalizedEmployee["paymentMode"],
    bankDetails: {
      accountHolderName: cleanString(pick({ ...body, ...bankRaw }, ["accountHolderName", "Account Holder Name"]), 160),
      bankNameAndBranch: cleanString(pick({ ...body, ...bankRaw }, ["bankNameAndBranch", "bankName", "Bank Name & Branch"]), 200),
      accountNumber: cleanString(pick({ ...body, ...bankRaw }, ["accountNumber", "Account Number"]), 40).replace(/\s+/g, ""),
      ifscCode: cleanUpper(pick({ ...body, ...bankRaw }, ["ifscCode", "IFSC"]), 20),
      upiId: cleanString(pick({ ...body, ...bankRaw }, ["upiId", "UPI ID"]), 120),
    },

    aadhaarNumber: cleanDigits(pick(body, ["aadhaarNumber", "aadhaar", "Aadhaar"]), 12),
    panNumber: cleanUpper(pick(body, ["panNumber", "pan", "PAN"]), 10),
    documents: {
      aadhaarCopy: cleanFile(pick(docsRaw, ["aadhaarCopy"]) ?? (docsRaw as Record<string, unknown>).aadhaar),
      panCopy: cleanFile(pick(docsRaw, ["panCopy"]) ?? (docsRaw as Record<string, unknown>).pan),
      resume: cleanFile(pick(docsRaw, ["resume"])),
      qualificationCertificates: cleanFiles(pick(docsRaw, ["qualificationCertificates", "certificates"])),
      appointmentLetter: cleanFile(pick(docsRaw, ["appointmentLetter"])),
    },

    portalAccess: {
      enabled: parseBoolean(pick(portalRaw, ["enabled"]) ?? (body as Record<string, unknown>).portalAccessEnabled),
      loginEmail: cleanLower(pick(portalRaw, ["loginEmail"]) ?? (body as Record<string, unknown>).portalLoginEmail, 320),
      role: cleanUpper(pick(portalRaw, ["role"]) ?? (body as Record<string, unknown>).portalRole, 40) || "EMPLOYEE",
      passwordPlain: cleanString(pick(portalRaw, ["password"]) ?? (body as Record<string, unknown>).portalPassword, 200) || undefined,
    },
  };

  // Basic validations (non-blocking for partial imports unless allowPartial=false and field invalid)
  if (!data.fullName) issues.push({ field: "fullName", message: "Full name is required.", severity: "error" });
  if (data.primaryMobile && !isValidIndianMobile(data.primaryMobile)) issues.push({ field: "primaryMobile", message: "Primary mobile must be a valid 10-digit Indian number.", severity: "error" });
  if (data.alternateMobile && !isValidIndianMobile(data.alternateMobile)) issues.push({ field: "alternateMobile", message: "Alternate mobile must be a valid 10-digit Indian number.", severity: "error" });
  if (data.emergencyContact.phone && !isValidIndianMobile(data.emergencyContact.phone)) issues.push({ field: "emergencyContact.phone", message: "Emergency contact phone must be a valid 10-digit number.", severity: "error" });
  if (data.personalEmail && !isValidEmail(data.personalEmail)) issues.push({ field: "personalEmail", message: "Personal email is invalid.", severity: "error" });
  if (data.presentAddress.pinCode && !isValidPinCode(data.presentAddress.pinCode)) issues.push({ field: "presentAddress.pinCode", message: "Present PIN code must be 6 digits.", severity: "error" });
  if (data.permanentAddress.pinCode && !isValidPinCode(data.permanentAddress.pinCode)) issues.push({ field: "permanentAddress.pinCode", message: "Permanent PIN code must be 6 digits.", severity: "error" });
  if (data.aadhaarNumber && !isValidAadhaar(data.aadhaarNumber)) issues.push({ field: "aadhaarNumber", message: "Aadhaar must be 12 digits.", severity: "error" });
  if (data.panNumber && !isValidPan(data.panNumber)) issues.push({ field: "panNumber", message: "PAN format is invalid.", severity: "error" });
  if (data.bankDetails.ifscCode && !isValidIfsc(data.bankDetails.ifscCode)) issues.push({ field: "bankDetails.ifscCode", message: "IFSC format is invalid.", severity: "error" });
  if (data.portalAccess.enabled) {
    if (!data.portalAccess.loginEmail || !isValidEmail(data.portalAccess.loginEmail)) {
      issues.push({ field: "portalAccess.loginEmail", message: "A valid login email is required when portal access is enabled.", severity: "error" });
    }
    if (!existing?.portalAccess && !data.portalAccess.passwordPlain) {
      // create case with no existing password
      const existingHash = ((existing?.portalAccess as Record<string, unknown> | undefined)?.passwordHash as string | undefined) || "";
      if (!existingHash) issues.push({ field: "portalAccess.password", message: "Portal password is required when enabling access for a new employee.", severity: "error" });
    }
  }

  return { data, issues };
}

export function issueMessages(issues: EmployeeIssue[], severity: "error" | "warning" = "error") {
  return issues.filter((issue) => issue.severity === severity).map((issue) => issue.message);
}

export function publicEmployee(doc: Record<string, unknown>, options?: { maskSensitive?: boolean; includeSecrets?: boolean }) {
  const maskSensitive = options?.maskSensitive ?? true;
  const portal = objectValue(doc.portalAccess);
  const aadhaar = cleanDigits(doc.aadhaarNumber, 12);
  return {
    id: String(doc._id ?? ""),
    employeeId: cleanString(doc.employeeId),
    profilePhoto: cleanFile(doc.profilePhoto),
    fullName: cleanString(doc.fullName),
    fatherOrSpouseName: cleanString(doc.fatherOrSpouseName),
    dob: doc.dob ?? null,
    gender: cleanString(doc.gender),
    bloodGroup: cleanString(doc.bloodGroup),
    maritalStatus: cleanString(doc.maritalStatus),
    primaryMobile: cleanString(doc.primaryMobile),
    alternateMobile: cleanString(doc.alternateMobile),
    personalEmail: cleanString(doc.personalEmail),
    presentAddress: doc.presentAddress ?? {},
    permanentAddress: doc.permanentAddress ?? {},
    emergencyContact: doc.emergencyContact ?? {},
    dateOfJoining: doc.dateOfJoining ?? null,
    employmentType: cleanString(doc.employmentType),
    department: cleanString(doc.department),
    designation: cleanString(doc.designation),
    assignedSkills: Array.isArray(doc.assignedSkills) ? doc.assignedSkills : [],
    shiftTimings: cleanString(doc.shiftTimings),
    reportingManager: cleanString(doc.reportingManager),
    status: cleanString(doc.status) || "Active",
    relievingDate: doc.relievingDate ?? null,
    highestQualification: cleanString(doc.highestQualification),
    specialization: cleanString(doc.specialization),
    universityOrBoard: cleanString(doc.universityOrBoard),
    passingYear: doc.passingYear ?? null,
    priorExperience: cleanString(doc.priorExperience),
    previousOrganisation: cleanString(doc.previousOrganisation),
    salaryStructureType: cleanString(doc.salaryStructureType),
    basicSalary: Number(doc.basicSalary ?? 0),
    allowances: Array.isArray(doc.allowances) ? doc.allowances : [],
    deductions: Array.isArray(doc.deductions) ? doc.deductions : [],
    paymentMode: cleanString(doc.paymentMode),
    bankDetails: doc.bankDetails ?? {},
    aadhaarNumber: maskSensitive ? maskAadhaar(aadhaar) : aadhaar,
    aadhaarMasked: maskAadhaar(aadhaar),
    panNumber: cleanUpper(doc.panNumber, 10),
    documents: doc.documents ?? {},
    portalAccess: {
      enabled: Boolean(portal.enabled),
      loginEmail: cleanLower(portal.loginEmail, 320),
      role: cleanUpper(portal.role, 40) || "EMPLOYEE",
      ...(options?.includeSecrets ? {} : {}),
    },
    isDeleted: Boolean(doc.isDeleted),
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

export function buildEmployeeWriteDoc(data: NormalizedEmployee, existing?: Record<string, unknown> | null) {
  const doc: Record<string, unknown> = {
    ...data,
    employeeId: data.employeeId || cleanUpper(existing?.employeeId, 40) || undefined,
    fullName: data.fullName,
    personalEmail: data.personalEmail,
    panNumber: data.panNumber,
  };

  // Never persist plaintext portal password.
  const portal = { ...data.portalAccess } as Record<string, unknown>;
  delete portal.passwordPlain;
  // Preserve existing hash when not changed.
  if (!portal.passwordHash) {
    const existingHash = ((existing?.portalAccess as Record<string, unknown> | undefined)?.passwordHash as string | undefined) || "";
    if (existingHash) portal.passwordHash = existingHash;
  }
  // If access disabled, keep loginEmail cleared? No, keep it (harmless) but disabled.
  doc.portalAccess = portal;
  delete (doc as Record<string, unknown>).portalPassword;
  return doc;
}

export async function applyPortalPassword(data: NormalizedEmployee, existing?: Record<string, unknown> | null) {
  const next = { ...data, portalAccess: { ...data.portalAccess } };
  const plain = next.portalAccess.passwordPlain?.trim();
  if (plain) {
    next.portalAccess.passwordHash = await bcrypt.hash(plain, 12);
    return next;
  }
  const existingHash = ((existing?.portalAccess as Record<string, unknown> | undefined)?.passwordHash as string | undefined) || "";
  if (existingHash) {
    next.portalAccess.passwordHash = existingHash;
  }
  return next;
}

export async function reserveEmployeeId(prefix: string) {
  const year = new Date().getFullYear();
  const safePrefix = cleanUpper(prefix, 16).replace(/[^A-Z0-9/-]/g, "") || "EMP";
  const counterId = `employee:${safePrefix}:${year}`;
  const counter = await EmployeeCounter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  const seq = Number((counter as { seq?: number } | null)?.seq ?? 1);
  return formatEmployeeId(safePrefix, year, seq);
}

export async function ensureUniqueEmployeeId(preferred: string | undefined, prefix: string) {
  const candidate = cleanUpper(preferred, 40);
  if (candidate) {
    const exists = await Employee.exists({ employeeId: candidate, isDeleted: false });
    if (exists) throw new Error("EMPLOYEE_ID_EXISTS");
    return candidate;
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = await reserveEmployeeId(prefix);
    const exists = await Employee.exists({ employeeId: id });
    if (!exists) return id;
  }
  throw new Error("EMPLOYEE_ID_GENERATION_FAILED");
}

export async function findEmployeeDuplicate(data: NormalizedEmployee, excludeId?: string) {
  const clauses: Record<string, unknown>[] = [];
  if (data.employeeId) clauses.push({ employeeId: data.employeeId });
  if (data.primaryMobile) clauses.push({ primaryMobile: data.primaryMobile });
  if (data.aadhaarNumber) clauses.push({ aadhaarNumber: data.aadhaarNumber });
  if (data.portalAccess.enabled && data.portalAccess.loginEmail) clauses.push({ "portalAccess.loginEmail": data.portalAccess.loginEmail });
  if (clauses.length === 0) return null;

  const filter: Record<string, unknown> = { isDeleted: false, $or: clauses };
  if (excludeId && mongoose.isValidObjectId(excludeId)) filter._id = { $ne: excludeId };
  return Employee.findOne(filter).select("employeeId fullName primaryMobile aadhaarNumber portalAccess.loginEmail").lean();
}

export function employeeMatchesDuplicate(existing: Record<string, unknown>, data: NormalizedEmployee) {
  return (
    (data.employeeId && cleanUpper(existing.employeeId, 40) === data.employeeId) ||
    (data.primaryMobile && cleanString(existing.primaryMobile) === data.primaryMobile) ||
    (data.aadhaarNumber && cleanDigits(existing.aadhaarNumber, 12) === data.aadhaarNumber)
  );
}

export function mergeNonEmptyEmployee(existing: Record<string, unknown>, incoming: NormalizedEmployee) {
  const merged: Record<string, unknown> = { ...existing };
  const assign = (key: string, value: unknown) => {
    if (value === undefined || value === null) return;
    if (typeof value === "string") {
      if (value.trim() === "") return;
      merged[key] = value;
      return;
    }
    if (typeof value === "number") {
      if (value === 0 && Number(existing[key] ?? 0) > 0) return;
      merged[key] = value;
      return;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) return;
      merged[key] = value;
      return;
    }
    if (value instanceof Date) {
      merged[key] = value;
      return;
    }
    if (typeof value === "object") {
      const current = objectValue(existing[key]);
      const nextObj = objectValue(value);
      const out: Record<string, unknown> = { ...current };
      for (const [k, v] of Object.entries(nextObj)) {
        if (typeof v === "string") {
          if (v.trim() !== "") out[k] = v;
        } else if (typeof v === "number") {
          if (!(v === 0 && Number(current[k] ?? 0) > 0)) out[k] = v;
        } else if (Array.isArray(v)) {
          if (v.length > 0) out[k] = v;
        } else if (v && typeof v === "object") {
          const nested = mergeNonEmptyEmployee(current[k] as Record<string, unknown> ?? {}, v as unknown as NormalizedEmployee);
          out[k] = nested;
        } else if (v !== undefined && v !== null) {
          out[k] = v;
        }
      }
      merged[key] = out;
    }
  };

  for (const [key, value] of Object.entries(incoming as unknown as Record<string, unknown>)) {
    if (key === "employeeId") continue; // never change id on merge
    if (key === "profilePhoto" || key === "documents") {
      // merge nested file objects carefully
      const cur = objectValue(existing[key]);
      const inc = objectValue(value);
      const out: Record<string, unknown> = { ...cur };
      for (const [k, v] of Object.entries(inc)) {
        const file = v as { url?: string };
        const curFile = out[k] as { url?: string } | undefined;
        if (Array.isArray(v)) {
          if (v.length > 0) out[k] = v;
        } else if (file && typeof file === "object" && "url" in file) {
          if (file.url) out[k] = v;
          else if (curFile?.url) out[k] = curFile;
        } else if (v && typeof v === "object") {
          out[k] = mergeNonEmptyEmployee((cur[k] as Record<string, unknown>) ?? {}, v as unknown as NormalizedEmployee);
        }
      }
      merged[key] = out;
      continue;
    }
    if (key === "portalAccess") {
      const cur = objectValue(existing.portalAccess);
      const inc = objectValue(value);
      const out: Record<string, unknown> = { ...cur };
      if (typeof inc.enabled === "boolean") out.enabled = inc.enabled;
      if (cleanString(inc.loginEmail)) out.loginEmail = cleanString(inc.loginEmail).toLowerCase();
      if (cleanString(inc.role)) out.role = cleanString(inc.role).toUpperCase();
      if (cleanString(inc.passwordHash)) out.passwordHash = cleanString(inc.passwordHash);
      merged.portalAccess = out;
      continue;
    }
    assign(key, value);
  }
  return merged;
}

export function toEmployeeExportRow(doc: Record<string, unknown>) {
  const portal = objectValue(doc.portalAccess);
  const present = objectValue(doc.presentAddress);
  const permanent = objectValue(doc.permanentAddress);
  const emergency = objectValue(doc.emergencyContact);
  const bank = objectValue(doc.bankDetails);
  return {
    "Employee ID": cleanString(doc.employeeId),
    "Full Name": cleanString(doc.fullName),
    "Father/Spouse Name": cleanString(doc.fatherOrSpouseName),
    "DOB": doc.dob ? new Date(doc.dob as string).toISOString().slice(0, 10) : "",
    "Gender": cleanString(doc.gender),
    "Blood Group": cleanString(doc.bloodGroup),
    "Marital Status": cleanString(doc.maritalStatus),
    "Primary Mobile": cleanString(doc.primaryMobile),
    "Alternate Mobile": cleanString(doc.alternateMobile),
    "Personal Email": cleanString(doc.personalEmail),
    "Present Address": cleanString(present.street),
    "Present City": cleanString(present.city),
    "Present State": cleanString(present.state),
    "Present PIN Code": cleanString(present.pinCode),
    "Permanent Address": cleanString(permanent.street),
    "Permanent City": cleanString(permanent.city),
    "Permanent State": cleanString(permanent.state),
    "Permanent PIN Code": cleanString(permanent.pinCode),
    "Emergency Contact Name": cleanString(emergency.name),
    "Emergency Contact Relation": cleanString(emergency.relation),
    "Emergency Contact Phone": cleanString(emergency.phone),
    "Date Of Joining": doc.dateOfJoining ? new Date(doc.dateOfJoining as string).toISOString().slice(0, 10) : "",
    "Employment Type": cleanString(doc.employmentType),
    "Department": cleanString(doc.department),
    "Designation": cleanString(doc.designation),
    "Assigned Skills": Array.isArray(doc.assignedSkills) ? doc.assignedSkills.join(", ") : "",
    "Shift Timings": cleanString(doc.shiftTimings),
    "Reporting Manager": cleanString(doc.reportingManager),
    "Status": cleanString(doc.status),
    "Relieving Date": doc.relievingDate ? new Date(doc.relievingDate as string).toISOString().slice(0, 10) : "",
    "Highest Qualification": cleanString(doc.highestQualification),
    "Specialization": cleanString(doc.specialization),
    "University/Board": cleanString(doc.universityOrBoard),
    "Passing Year": doc.passingYear ?? "",
    "Prior Experience": cleanString(doc.priorExperience),
    "Previous Organisation": cleanString(doc.previousOrganisation),
    "Salary Structure Type": cleanString(doc.salaryStructureType),
    "Basic Salary": Number(doc.basicSalary ?? 0),
    "Allowances": Array.isArray(doc.allowances) ? (doc.allowances as SalaryLine[]).map((a) => `${a.head}:${a.amount}`).join(" | ") : "",
    "Deductions": Array.isArray(doc.deductions) ? (doc.deductions as SalaryLine[]).map((a) => `${a.head}:${a.amount}`).join(" | ") : "",
    "Payment Mode": cleanString(doc.paymentMode),
    "Account Holder Name": cleanString(bank.accountHolderName),
    "Bank Name & Branch": cleanString(bank.bankNameAndBranch),
    "Account Number": cleanString(bank.accountNumber),
    "IFSC": cleanString(bank.ifscCode),
    "UPI ID": cleanString(bank.upiId),
    "Aadhaar Number": maskAadhaar(cleanDigits(doc.aadhaarNumber, 12)),
    "PAN Number": cleanUpper(doc.panNumber, 10),
    "Portal Access Enabled": Boolean(portal.enabled) ? "Yes" : "No",
    "Portal Login Email": cleanLower(portal.loginEmail, 320),
    "Portal Role": cleanUpper(portal.role, 40),
    "Created At": doc.createdAt ? new Date(doc.createdAt as string).toISOString() : "",
  };
}
