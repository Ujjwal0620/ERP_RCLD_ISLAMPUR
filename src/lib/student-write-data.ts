import mongoose from "mongoose";

export const STUDENT_STRING_FIELDS = [
  "fullName", "studentName", "applicantName", "fatherName", "fatherOrHusbandName", "motherName",
  "nationality", "gender", "sex", "aadhaarNumber", "photoUrl", "signatureUrl",
  "classRollNumber", "registrationNoHo", "aecCode", "formNo", "formNumber", "reference",
  "referralId", "referralName", "marketingEmployeeId", "marketingEmployeeName", "studentMobile", "phone", "mobileNumber",
  "guardianContactNumber", "altPhone", "whatsappNumber", "whatsapp", "email",
  "address", "sourceAddressRaw", "presentAddress", "village", "ward", "wardVillage",
  "postOffice", "po", "policeStation", "ps", "district", "state", "pin", "pincode", "pinCode",
  "nearestLandmark", "landmark", "permanentAddress", "permanentPostOffice",
  "permanentPoliceStation", "permanentDistrict", "permanentState", "permanentPin",
  "permanentNearestLandmark", "declarationPlace", "courseName", "courseCode", "course",
  "currentCourse", "batch", "feeStatus", "status", "studentNumber",
  "qualification", "sourceQualification", "idCardNumber", "stCode", "currentStCode", "regnNo"
] as const;

export const STUDENT_DATE_FIELDS = [
  "dateOfBirth", "dob", "admissionDate", "dateOfAdmission", "declarationDate", "currentAdmissionDate"
] as const;

export const STUDENT_NUMBER_FIELDS = ["photoVersion"] as const;
export const STUDENT_BOOLEAN_FIELDS = ["hasPhoto", "archived", "sameAsPresentAddress"] as const;

export function normalizeDateInput(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  }
  if (/^\d{2}[/-]\d{2}[/-]\d{4}$/.test(text)) {
    const [day, month, year] = text.split(/[/-]/).map(Number);
    return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const hasText = (value: unknown) => value !== undefined && value !== null && String(value).trim() !== "";

type PickOptions = {
  /**
   * When true, fields explicitly present in the body are written even when
   * empty, so an edit can clear a value instead of silently keeping the old
   * one. Create flows keep the default (ignore blanks).
   */
  allowClear?: boolean;
};

export function pickStudentWriteData(
  body: Record<string, unknown>,
  options: PickOptions = {},
) {
  const data: Record<string, unknown> = {};
  const allowClear = options.allowClear === true;
  const get = (key: string) => body[key];
  const first = (...keys: string[]) => keys.map(get).find(hasText);

  for (const key of STUDENT_STRING_FIELDS) {
    const value = get(key);
    if (hasText(value)) data[key] = String(value).trim();
    else if (allowClear && value !== undefined && value !== null)
      data[key] = String(value).trim();
  }

  // The record keeps several historical aliases of the same value. Update all
  // of them together so lists, search, dashboard and prints cannot keep showing
  // a stale name/father/course from one of the old columns.
  if (["fullName", "studentName", "applicantName"].some((key) => get(key) !== undefined)) {
    const name = String(data.fullName ?? data.studentName ?? data.applicantName ?? "").trim();
    data.fullName = name;
    data.studentName = name;
    data.applicantName = name;
    data.cleanName = name;
  }
  if (get("fatherName") !== undefined || get("fatherOrHusbandName") !== undefined) {
    const father = String(data.fatherOrHusbandName ?? data.fatherName ?? "").trim();
    data.fatherName = father;
    data.fatherOrHusbandName = father;
  }
  if (["courseName", "course", "currentCourse"].some((key) => get(key) !== undefined)) {
    const course = String(data.courseName ?? data.course ?? data.currentCourse ?? "").trim();
    data.courseName = course;
    data.course = course;
    data.currentCourse = course;
  }
  if (hasText(data.gender) && !hasText(data.sex)) data.sex = data.gender;
  if (hasText(data.sex) && !hasText(data.gender)) data.gender = data.sex;
  const fullName = first("fullName", "studentName", "applicantName", "name");
  if (fullName) data.fullName = String(fullName).trim();
  const fatherName = first("fatherName", "fatherOrHusbandName", "guardianName");
  const fatherOrHusbandName = first("fatherOrHusbandName", "fatherName", "guardianName");
  if (fatherName) data.fatherName = String(fatherName).trim();
  if (fatherOrHusbandName) data.fatherOrHusbandName = String(fatherOrHusbandName).trim();
  const applicantName = first("applicantName", "fullName", "studentName", "name");
  if (applicantName) data.applicantName = String(applicantName).trim();
  const dob = first("dateOfBirth", "dob");
  if (dob) data.dateOfBirth = String(dob).trim();
  const admissionDate = first("admissionDate", "dateOfAdmission");
  if (admissionDate) data.admissionDate = String(admissionDate).trim();
  const declarationDate = first("declarationDate");
  if (declarationDate) data.declarationDate = String(declarationDate).trim();

  for (const key of STUDENT_DATE_FIELDS) {
    const fallbackKey = key === "dateOfBirth" ? "dob" : key === "admissionDate" ? "dateOfAdmission" : key;
    const value = get(key) !== undefined ? get(key) : get(fallbackKey);
    const normalized = normalizeDateInput(value);
    if (normalized) data[key] = normalized;
    else if (allowClear && get(key) !== undefined) data[key] = null;
  }
  // The edit forms write the modern columns; keep the legacy duplicates equal
  // to them so every page (some read `dob`, some `dateOfBirth`) agrees.
  if (data.dateOfBirth !== undefined) data.dob = data.dateOfBirth;
  else if (data.dob !== undefined) data.dateOfBirth = data.dob;
  if (data.admissionDate !== undefined) data.dateOfAdmission = data.admissionDate;
  else if (data.dateOfAdmission !== undefined) data.admissionDate = data.dateOfAdmission;
  for (const key of STUDENT_NUMBER_FIELDS) {
    const value = get(key);
    if (hasText(value) && Number.isFinite(Number(value))) data[key] = Number(value);
  }
  for (const key of STUDENT_BOOLEAN_FIELDS) {
    const value = get(key);
    if (value !== undefined && value !== null && value !== "") data[key] = value === true || value === "true";
  }

  // Multi-batch membership whitelist. Student schema is `strict: "throw"`, so
  // any edit form posting existing membership values must be allowed through.
  // Legacy `batchId`/`batchCode` mirror `batchIds[0]`/`batchCodes[0]`.
  if (
    body.batchIds !== undefined || body.batchCodes !== undefined ||
    body.batchId !== undefined || body.batchCode !== undefined
  ) {
    const toId = (value: unknown) => {
      const text = String(value ?? "").trim();
      return mongoose.isValidObjectId(text) ? text : "";
    };
    const rawIds = Array.isArray(body.batchIds) ? body.batchIds : body.batchIds ? [body.batchIds] : [];
    const ids = [...new Set([...rawIds, body.batchId].map(toId).filter(Boolean))];
    const rawCodes = Array.isArray(body.batchCodes) ? body.batchCodes : body.batchCodes ? [body.batchCodes] : [];
    const codes = [...new Set(
      [...rawCodes, body.batchCode].map((value) => String(value ?? "").trim().toUpperCase()).filter(Boolean)
    )];
    data.batchIds = ids.map((id) => new mongoose.Types.ObjectId(id));
    data.batchCodes = codes;
    if (body.batchId !== undefined || body.batchIds !== undefined) {
      data.batchId = ids[0] ? new mongoose.Types.ObjectId(ids[0]) : null;
    }
    if (body.batchCode !== undefined || body.batchCodes !== undefined) {
      data.batchCode = codes[0] || "";
    }
  }

  if (Array.isArray(body.qualifications)) {
    data.qualifications = body.qualifications.slice(0, 3).map((row: unknown) => {
      const item = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
      const pick = (...keys: string[]) => {
        const found = keys.map(key => item[key]).find(hasText);
        return hasText(found) ? String(found).trim() : "";
      };
      return {
        examCourse: pick("examCourse", "course", "qualification"),
        collegeInstitute: pick("collegeInstitute", "institute", "college", "school"),
        boardUniversity: pick("boardUniversity", "board", "university"),
        year: pick("year", "passingYear"),
        percentage: pick("percentage")
      };
    });
  }

  const enclosures = body.enclosures;
  if (enclosures !== undefined) {
    if (Array.isArray(enclosures) || typeof enclosures === "string") {
      const items = (Array.isArray(enclosures) ? enclosures : enclosures.split(/[,;\n]+/)).map(item => String(item).trim().toLowerCase());
      const has = (...keys: string[]) => items.some(item => keys.some(key => item.includes(key)));
      data.enclosures = {
        stampPhoto: has("stamp", "photo", "photograph"),
        aadharBirthCert: has("aadhar", "aadhaar", "birth"),
        marksheetCertificate: has("marksheet", "certificate"),
        qualifyingCertificates: has("qualifying"),
        matricAdmitCard: has("matric", "admit")
      };
    } else if (enclosures && typeof enclosures === "object") {
      const item = enclosures as Record<string, unknown>;
      const has = (...keys: string[]) => keys.some(key => item[key] === true || item[key] === "true");
      data.enclosures = {
        stampPhoto: has("stampPhoto", "stampPhotoSubmitted", "photo", "photograph"),
        aadharBirthCert: has("aadharBirthCert", "aadhar", "aadhaar", "birthCertificate"),
        marksheetCertificate: has("marksheetCertificate", "marksheet", "certificate"),
        qualifyingCertificates: has("qualifyingCertificates", "qualifying"),
        matricAdmitCard: has("matricAdmitCard", "matric", "admitCard")
      };
    }
  }

  if (!hasText(data.studentNumber) && hasText(body.registrationCode)) data.studentNumber = String(body.registrationCode).trim();
  if (!hasText(data.studentNumber) && hasText(body.code)) data.studentNumber = String(body.code).trim();
  return data;
}
