import * as XLSX from "xlsx";
import {
  cleanDigits,
  cleanLower,
  cleanString,
  cleanUpper,
} from "@/lib/employee";
import { normalizeEmployeePayload, type EmployeeIssue, type NormalizedEmployee } from "@/lib/employee-normalize";

export const EMPLOYEE_IMPORT_FIELDS = [
  "employeeId",
  "fullName",
  "fatherOrSpouseName",
  "dob",
  "gender",
  "bloodGroup",
  "maritalStatus",
  "primaryMobile",
  "alternateMobile",
  "personalEmail",
  "presentStreet",
  "presentCity",
  "presentState",
  "presentPinCode",
  "permanentSameAsPresent",
  "permanentStreet",
  "permanentCity",
  "permanentState",
  "permanentPinCode",
  "emergencyContactName",
  "emergencyContactRelation",
  "emergencyContactPhone",
  "dateOfJoining",
  "employmentType",
  "department",
  "designation",
  "assignedSkills",
  "shiftTimings",
  "reportingManager",
  "status",
  "relievingDate",
  "highestQualification",
  "specialization",
  "universityOrBoard",
  "passingYear",
  "priorExperience",
  "previousOrganisation",
  "salaryStructureType",
  "basicSalary",
  "allowances",
  "deductions",
  "paymentMode",
  "accountHolderName",
  "bankNameAndBranch",
  "accountNumber",
  "ifscCode",
  "upiId",
  "aadhaarNumber",
  "panNumber",
  "profilePhotoUrl",
  "aadhaarCopyUrl",
  "panCopyUrl",
  "resumeUrl",
  "qualificationCertificatesUrls",
  "appointmentLetterUrl",
  "portalAccessEnabled",
  "portalLoginEmail",
  "portalRole",
] as const;

export type EmployeeImportField = (typeof EMPLOYEE_IMPORT_FIELDS)[number];

export const EMPLOYEE_FIELD_LABELS: Record<EmployeeImportField, string> = {
  employeeId: "Employee ID",
  fullName: "Full Name",
  fatherOrSpouseName: "Father/Spouse Name",
  dob: "DOB",
  gender: "Gender",
  bloodGroup: "Blood Group",
  maritalStatus: "Marital Status",
  primaryMobile: "Primary Mobile",
  alternateMobile: "Alternate Mobile",
  personalEmail: "Personal Email",
  presentStreet: "Present Address",
  presentCity: "Present City",
  presentState: "Present State",
  presentPinCode: "Present PIN Code",
  permanentSameAsPresent: "Permanent Same As Present",
  permanentStreet: "Permanent Address",
  permanentCity: "Permanent City",
  permanentState: "Permanent State",
  permanentPinCode: "Permanent PIN Code",
  emergencyContactName: "Emergency Contact Name",
  emergencyContactRelation: "Emergency Contact Relation",
  emergencyContactPhone: "Emergency Contact Phone",
  dateOfJoining: "Date Of Joining",
  employmentType: "Employment Type",
  department: "Department",
  designation: "Designation",
  assignedSkills: "Assigned Skills",
  shiftTimings: "Shift Timings",
  reportingManager: "Reporting Manager",
  status: "Status",
  relievingDate: "Relieving Date",
  highestQualification: "Highest Qualification",
  specialization: "Specialization",
  universityOrBoard: "University/Board",
  passingYear: "Passing Year",
  priorExperience: "Prior Experience",
  previousOrganisation: "Previous Organisation",
  salaryStructureType: "Salary Structure Type",
  basicSalary: "Basic Salary",
  allowances: "Allowances",
  deductions: "Deductions",
  paymentMode: "Payment Mode",
  accountHolderName: "Account Holder Name",
  bankNameAndBranch: "Bank Name & Branch",
  accountNumber: "Account Number",
  ifscCode: "IFSC",
  upiId: "UPI ID",
  aadhaarNumber: "Aadhaar Number",
  panNumber: "PAN Number",
  profilePhotoUrl: "Profile Photo URL",
  aadhaarCopyUrl: "Aadhaar Copy URL",
  panCopyUrl: "PAN Copy URL",
  resumeUrl: "Resume URL",
  qualificationCertificatesUrls: "Qualification Certificates URLs",
  appointmentLetterUrl: "Appointment Letter URL",
  portalAccessEnabled: "Portal Access Enabled",
  portalLoginEmail: "Portal Login Email",
  portalRole: "Portal Role",
};

const HEADER_ALIASES: Record<string, EmployeeImportField> = {
  employeeid: "employeeId",
  empid: "employeeId",
  employeecode: "employeeId",
  id: "employeeId",
  fullname: "fullName",
  name: "fullName",
  employeename: "fullName",
  fathername: "fatherOrSpouseName",
  fatherspousename: "fatherOrSpouseName",
  spouseName: "fatherOrSpouseName",
  fatherhusbandname: "fatherOrSpouseName",
  dob: "dob",
  dateofbirth: "dob",
  birthdate: "dob",
  gender: "gender",
  bloodgroup: "bloodGroup",
  maritalstatus: "maritalStatus",
  primarymobile: "primaryMobile",
  mobile: "primaryMobile",
  mobilenumber: "primaryMobile",
  phone: "primaryMobile",
  contactnumber: "primaryMobile",
  whatsappnumber: "primaryMobile",
  alternatemobile: "alternateMobile",
  alternatephone: "alternateMobile",
  personalemail: "personalEmail",
  email: "personalEmail",
  emailaddress: "personalEmail",
  presentaddress: "presentStreet",
  presentstreet: "presentStreet",
  presentaddressline: "presentStreet",
  address: "presentStreet",
  presentcity: "presentCity",
  city: "presentCity",
  presentstate: "presentState",
  state: "presentState",
  presentpincode: "presentPinCode",
  presentpin: "presentPinCode",
  pincode: "presentPinCode",
  pin: "presentPinCode",
  permanentsameaspresent: "permanentSameAsPresent",
  sameaspresent: "permanentSameAsPresent",
  permanentaddress: "permanentStreet",
  permanentstreet: "permanentStreet",
  permanentcity: "permanentCity",
  permanentstate: "permanentState",
  permanentpincode: "permanentPinCode",
  emergencycontactname: "emergencyContactName",
  emergencyname: "emergencyContactName",
  emergencycontactrelation: "emergencyContactRelation",
  emergencyrelation: "emergencyContactRelation",
  emergencycontactphone: "emergencyContactPhone",
  emergencyphone: "emergencyContactPhone",
  dateofjoining: "dateOfJoining",
  joiningdate: "dateOfJoining",
  doj: "dateOfJoining",
  employmenttype: "employmentType",
  typeofemployment: "employmentType",
  department: "department",
  designation: "designation",
  role: "designation",
  jobtitle: "designation",
  assignedskills: "assignedSkills",
  skills: "assignedSkills",
  subjects: "assignedSkills",
  shifttimings: "shiftTimings",
  shift: "shiftTimings",
  reportingmanager: "reportingManager",
  manager: "reportingManager",
  status: "status",
  employeestatus: "status",
  relievingdate: "relievingDate",
  highestqualification: "highestQualification",
  qualification: "highestQualification",
  specialization: "specialization",
  universityorboard: "universityOrBoard",
  university: "universityOrBoard",
  board: "universityOrBoard",
  passingyear: "passingYear",
  priorexperience: "priorExperience",
  experience: "priorExperience",
  previousorganisation: "previousOrganisation",
  previousorganization: "previousOrganisation",
  salarystructuretype: "salaryStructureType",
  basicsalary: "basicSalary",
  salary: "basicSalary",
  monthlysalary: "basicSalary",
  allowances: "allowances",
  deductions: "deductions",
  paymentmode: "paymentMode",
  accountholdername: "accountHolderName",
  banknameandbranch: "bankNameAndBranch",
  bankname: "bankNameAndBranch",
  accountnumber: "accountNumber",
  bankaccountnumber: "accountNumber",
  ifsc: "ifscCode",
  ifsccode: "ifscCode",
  upiid: "upiId",
  aadhaarnumber: "aadhaarNumber",
  aadhaar: "aadhaarNumber",
  aadharnumber: "aadhaarNumber",
  pannumber: "panNumber",
  pan: "panNumber",
  profilephoto: "profilePhotoUrl",
  profilephotourl: "profilePhotoUrl",
  photourl: "profilePhotoUrl",
  aadhaarcopyurl: "aadhaarCopyUrl",
  pancopyurl: "panCopyUrl",
  resumeurl: "resumeUrl",
  qualificationcertificatesurls: "qualificationCertificatesUrls",
  certificatesurls: "qualificationCertificatesUrls",
  appointmentletterurl: "appointmentLetterUrl",
  portalaccessenabled: "portalAccessEnabled",
  enableportalaccess: "portalAccessEnabled",
  portalloginemail: "portalLoginEmail",
  loginemail: "portalLoginEmail",
  portalrole: "portalRole",
};

function normalizeHeaderKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function suggestEmployeeMapping(headers: string[]): Record<string, EmployeeImportField | ""> {
  const mapping: Record<string, EmployeeImportField | ""> = {};
  const used = new Set<EmployeeImportField>();
  for (const header of headers) {
    const key = normalizeHeaderKey(header);
    const field = HEADER_ALIASES[key];
    if (field && !used.has(field)) {
      mapping[header] = field;
      used.add(field);
    } else {
      mapping[header] = "";
    }
  }
  return mapping;
}

export function parseSpreadsheet(buffer: Buffer, fileName: string): { headers: string[]; rows: Record<string, unknown>[]; sheetNames: string[] } {
  const lower = fileName.toLowerCase();
  const workbook = lower.endsWith(".csv")
    ? XLSX.read(buffer.toString("utf8"), { type: "string", raw: false })
    : XLSX.read(buffer, { type: "buffer", cellDates: true });

  const sheetNames = workbook.SheetNames.length ? workbook.SheetNames : ["Sheet1"];
  // use first sheet by default; caller may override by selecting a sheet and re-parsing
  const sheet = workbook.Sheets[sheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
  const headerSet = new Set<string>();
  for (const row of json) {
    for (const key of Object.keys(row)) {
      const trimmed = key.trim();
      if (trimmed) headerSet.add(trimmed);
    }
  }
  const headers = Array.from(headerSet);
  const rows = json.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) out[key.trim()] = value;
    return out;
  });
  return { headers, rows, sheetNames };
}

export function parseSpreadsheetSheet(buffer: Buffer, fileName: string, sheetName?: string) {
  const lower = fileName.toLowerCase();
  const workbook = lower.endsWith(".csv")
    ? XLSX.read(buffer.toString("utf8"), { type: "string", raw: false })
    : XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheetNames = workbook.SheetNames.length ? workbook.SheetNames : ["Sheet1"];
  const target = sheetName && workbook.Sheets[sheetName] ? sheetName : sheetNames[0];
  const sheet = workbook.Sheets[target];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
  const headerSet = new Set<string>();
  for (const row of json) for (const key of Object.keys(row)) { const trimmed = key.trim(); if (trimmed) headerSet.add(trimmed); }
  return { headers: Array.from(headerSet), rows: json.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) out[key.trim()] = value;
    return out;
  }), sheetNames, sheetName: target };
}

function splitList(value: unknown): string[] {
  return cleanString(value, 4000)
    .split(/[\n,|]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseMoneyLines(value: unknown): { head: string; amount: number }[] {
  const raw = cleanString(value, 2000);
  if (!raw) return [];
  // format: HRA:2000 | Travel:500
  return raw.split(/[|\n]+/).map((part) => {
    const chunk = part.trim();
    if (!chunk) return null;
    const match = chunk.match(/^(.*?)[=:]\s*(₹?\s*[\d,.]+)\s*$/);
    if (match) return { head: cleanString(match[1], 80), amount: Number(match[2].replace(/[₹,\s]/g, "")) || 0 };
    if (/^[\d,.]+$/.test(chunk)) return { head: "Allowance", amount: Number(chunk.replace(/[,\s]/g, "")) || 0 };
    return { head: cleanString(chunk, 80), amount: 0 };
  }).filter(Boolean) as { head: string; amount: number }[];
}

export function mapImportedRow(row: Record<string, unknown>, mapping: Record<string, string>) {
  const out: Record<string, unknown> = {};
  for (const [header, field] of Object.entries(mapping)) {
    if (!field) continue;
    out[field] = row[header];
  }

  // Build nested structures expected by normalizeEmployeePayload
  const payload: Record<string, unknown> = { ...out };
  payload.presentAddress = {
    street: out.presentStreet,
    city: out.presentCity,
    state: out.presentState,
    pinCode: out.presentPinCode,
  };
  payload.permanentAddress = {
    sameAsPresent: String(out.permanentSameAsPresent ?? "").toLowerCase() === "true" || String(out.permanentSameAsPresent ?? "") === "1" || cleanString(out.permanentSameAsPresent) === "Yes",
    street: out.permanentStreet,
    city: out.permanentCity,
    state: out.permanentState,
    pinCode: out.permanentPinCode,
  };
  payload.emergencyContact = {
    name: out.emergencyContactName,
    relation: out.emergencyContactRelation,
    phone: out.emergencyContactPhone,
  };
  payload.bankDetails = {
    accountHolderName: out.accountHolderName,
    bankNameAndBranch: out.bankNameAndBranch,
    accountNumber: out.accountNumber,
    ifscCode: out.ifscCode,
    upiId: out.upiId,
  };
  payload.documents = {
    aadhaarCopy: { url: cleanString(out.aadhaarCopyUrl, 1000), publicId: "", fileName: "" },
    panCopy: { url: cleanString(out.panCopyUrl, 1000), publicId: "", fileName: "" },
    resume: { url: cleanString(out.resumeUrl, 1000), publicId: "", fileName: "" },
    qualificationCertificates: splitList(out.qualificationCertificatesUrls).map((url) => ({ url, publicId: "", fileName: "" })),
    appointmentLetter: { url: cleanString(out.appointmentLetterUrl, 1000), publicId: "", fileName: "" },
  };
  payload.profilePhoto = { url: cleanString(out.profilePhotoUrl, 1000), publicId: "", fileName: "" };
  payload.portalAccess = {
    enabled: ["true", "1", "yes", "on"].includes(cleanString(out.portalAccessEnabled, 10).toLowerCase()),
    loginEmail: cleanLower(out.portalLoginEmail, 320),
    role: cleanUpper(out.portalRole, 40) || "EMPLOYEE",
  };

  // Allowances/deductions can come as "HRA:2000 | Travel:500"
  if (typeof out.allowances === "string") payload.allowances = parseMoneyLines(out.allowances);
  if (typeof out.deductions === "string") payload.deductions = parseMoneyLines(out.deductions);
  if (typeof out.assignedSkills === "string") payload.assignedSkills = splitList(out.assignedSkills);

  return payload;
}

export function validateMappedEmployee(row: Record<string, unknown>, mapping: Record<string, string>) {
  const payload = mapImportedRow(row, mapping);
  const normalized = normalizeEmployeePayload(payload, { allowPartial: true });
  // For import, ignore missing fullName? no, it is required.
  const issues = normalized.issues;
  return { payload, normalized: normalized.data, issues };
}

export type ImportPreviewRow = {
  rowNumber: number;
  data: NormalizedEmployee;
  issues: EmployeeIssue[];
  duplicateMatches: { id: string; employeeId: string; fullName: string; matchedBy: string[] }[];
  action: "create" | "duplicate" | "error";
};

export function getDuplicateMatchedBy(existing: Record<string, unknown>, data: NormalizedEmployee) {
  const matchedBy: string[] = [];
  if (data.employeeId && cleanUpper(existing.employeeId, 40) === data.employeeId) matchedBy.push("employeeId");
  if (data.primaryMobile && cleanString(existing.primaryMobile) === data.primaryMobile) matchedBy.push("primaryMobile");
  if (data.aadhaarNumber && cleanDigits(existing.aadhaarNumber, 12) === data.aadhaarNumber) matchedBy.push("aadhaarNumber");
  return matchedBy;
}

export function makeEmployeeTemplateRows() {
  return [
    {
      "Employee ID": "",
      "Full Name": "Asha Sharma",
      "Father/Spouse Name": "Ramesh Sharma",
      "DOB": "1992-05-14",
      "Gender": "Female",
      "Blood Group": "O+",
      "Marital Status": "Married",
      "Primary Mobile": "9876543210",
      "Alternate Mobile": "",
      "Personal Email": "asha.sharma@example.com",
      "Present Address": "MG Road",
      "Present City": "Islampur",
      "Present State": "West Bengal",
      "Present PIN Code": "733202",
      "Permanent Same As Present": "Yes",
      "Permanent Address": "MG Road",
      "Permanent City": "Islampur",
      "Permanent State": "West Bengal",
      "Permanent PIN Code": "733202",
      "Emergency Contact Name": "Ramesh Sharma",
      "Emergency Contact Relation": "Spouse",
      "Emergency Contact Phone": "9876543211",
      "Date Of Joining": "2026-04-01",
      "Employment Type": "Full-Time",
      "Department": "Academics",
      "Designation": "Faculty",
      "Assigned Skills": "Basic Computer, Tally",
      "Shift Timings": "Morning",
      "Reporting Manager": "",
      "Status": "Active",
      "Relieving Date": "",
      "Highest Qualification": "B.Com",
      "Specialization": "Accounting",
      "University/Board": "NB University",
      "Passing Year": "2014",
      "Prior Experience": "2 Years",
      "Previous Organisation": "ABC Institute",
      "Salary Structure Type": "Fixed Monthly",
      "Basic Salary": "18000",
      "Allowances": "HRA:2000 | Travel:1000",
      "Deductions": "PF:500",
      "Payment Mode": "Bank Transfer (NEFT/IMPS)",
      "Account Holder Name": "Asha Sharma",
      "Bank Name & Branch": "SBI Islampur",
      "Account Number": "12345678901",
      "IFSC": "SBIN0000123",
      "UPI ID": "asha@upi",
      "Aadhaar Number": "123412341234",
      "PAN Number": "ABCDE1234F",
      "Profile Photo URL": "",
      "Aadhaar Copy URL": "",
      "PAN Copy URL": "",
      "Resume URL": "",
      "Qualification Certificates URLs": "",
      "Appointment Letter URL": "",
      "Portal Access Enabled": "No",
      "Portal Login Email": "",
      "Portal Role": "EMPLOYEE",
    },
  ];
}

export function makeEmployeeTemplateWorkbook() {
  const wb = XLSX.utils.book_new();
  const rows = makeEmployeeTemplateRows();
  const ws = XLSX.utils.json_to_sheet(rows);
  // set column widths
  ws["!cols"] = Object.keys(rows[0]).map((key) => ({ wch: Math.max(14, Math.min(28, key.length + 2)) }));
  XLSX.utils.book_append_sheet(wb, ws, "Employees");
  const notes = [
    { Field: "Employee ID", Note: "Optional. Leave blank to auto-generate (e.g. EMP/2026/0001)." },
    { Field: "DOB / Date Of Joining / Relieving Date", Note: "Use YYYY-MM-DD format." },
    { Field: "Primary Mobile", Note: "10-digit Indian mobile number." },
    { Field: "PIN Code", Note: "6 digits." },
    { Field: "Aadhaar Number", Note: "12 digits." },
    { Field: "PAN Number", Note: "Format: ABCDE1234F." },
    { Field: "IFSC", Note: "Format: SBIN0000123." },
    { Field: "Allowances / Deductions", Note: "Use 'Head:Amount | Head:Amount' format. Example: HRA:2000 | Travel:1000" },
    { Field: "Assigned Skills", Note: "Comma-separated values." },
    { Field: "Permanent Same As Present", Note: "Yes/No. If Yes, permanent address will be copied from present address." },
    { Field: "Portal Access Enabled", Note: "Yes/No. Login email required when enabled. Password is set from profile edit (not import)." },
    { Field: "Duplicates", Note: "Duplicates are detected by Employee ID, Primary Mobile, or Aadhaar Number during import preview." },
  ];
  const wsNotes = XLSX.utils.json_to_sheet(notes);
  wsNotes["!cols"] = [{ wch: 28 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, wsNotes, "Instructions");
  return wb;
}
