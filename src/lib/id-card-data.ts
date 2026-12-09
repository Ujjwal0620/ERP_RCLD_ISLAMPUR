import type { IdCardStudent } from "@/lib/id-card-engine";
import { studentPhotoUrl } from "@/lib/student-photo";

export type NormalizedStudent = {
  id: string;
  fullName: string;
  applicantName: string;
  studentName: string;
  fatherName: string;
  fatherOrHusbandName: string;
  phoneNumbers: string[];
  email: string;
  gender: string;
  dateOfBirth: Date | string | null;
  motherName: string;
  aadhaarNumber: string;
  sex: string;
  formNo: string;
  registrationNoHo: string;
  reference: string;
  declarationDate: Date | string | null;
  declarationPlace: string;
  qualifications: unknown[];
  presentAddress: string;
  village: string;
  ward: string;
  policeStationAlt: string;
  pin: string;
  nearestLandmark: string;
  guardianContactNumber: string;
  altPhone: string;
  qualification: string;
  status: string;
  createdAt: Date | string | null;
  regnNo: string;
  normalizedStCode: string;
  studentNumber: string;
  formNumber: string;
  course: string;
  courseCode: string;
  admissionDate: Date | string | null;
  dateOfAdmission: string;
  idCardNumber: string;
  idCardSerial: number;
  isIdDownloaded: boolean;
  idIssuedAt: Date | string | null;
  lastDownloadedAt: Date | string | null;
  photoUrl: string;
  photoPublicId: string;
  photoVersion: number;
  idNumber: string;
  registrationNoAec: string;
  studentCode: string;
  aecCode: string;
  category: string;
  religion: string;
  nationality: string;
  state: string;
  idMarkOne: string;
  idMarkTwo: string;
  lastSchool: string;
  courseDuration: string;
  signatureUrl: string;
  placeOfIssue: string;
  enclosures: string[];
  address: string;
  wardVillage: string;
  postOffice: string;
  policeStation: string;
  district: string;
  pinCode: string;
  mobileNumber: string;
  currentCourse: string;
};

type RawRecord = Record<string, unknown>;
type IdentifierLike = { studentId?: unknown; code?: string | null };
type EnrollmentLike = {
  studentId?: unknown;
  registrationCode?: string | null;
  courseNameSnapshot?: string | null;
  admissionDate?: Date | string | null;
  batchNameSnapshot?: string | null;
};

const text = (value: unknown) => typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
const firstText = (...values: unknown[]) => values.map(text).find(Boolean) || "";
const textList = (value: unknown) => Array.isArray(value) ? value.map(text).filter(Boolean) : text(value) ? [text(value)] : [];
const enclosureList = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
  ? Object.keys(value as Record<string, unknown>).filter(key => (value as Record<string, unknown>)[key] === true)
  : textList(value);
const dateValue = (value: unknown): Date | string | null => value instanceof Date ? value : typeof value === "string" ? value : typeof value === "number" ? new Date(value) : null;
const numericValue = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : Number(text(value)) || 0;

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const STUDENT_LIST_FIELDS = [
  "_id", "fullName", "studentName", "applicantName", "name", "fatherName", "fatherOrHusbandName", "motherName",
  "phoneNumbers", "mobileNumber", "studentMobile", "phone", "guardianContactNumber", "altPhone", "whatsappNumber", "whatsapp",
  "email", "status", "archived", "createdAt", "photoUrl", "photoPublicId", "signatureUrl", "hasPhoto", "photoVersion",
  "normalizedStCode", "regnNo", "studentNumber", "enrollmentNo", "registrationNoAec", "registrationNoHo", "aecCode",
  "idCardNumber", "idCardNo", "isIdDownloaded", "isDownloaded", "idIssuedAt", "lastDownloadedAt", "address", "sourceAddressRaw",
  "presentAddress", "village", "ward", "wardVillage", "postOffice", "po", "policeStation", "ps", "district", "state",
  "pinCode", "pin", "pincode", "nearestLandmark", "permanentAddress", "permanentPostOffice", "permanentPoliceStation",
  "permanentDistrict", "permanentState", "permanentPin", "permanentNearestLandmark", "sameAsPresentAddress",
  "currentCourse", "courseName", "course", "courseCode", "batch", "batchCode", "batchId", "batchIds", "batchCodes", "formNumber", "formNo", "reference", "referralName",
  "marketingEmployeeName", "admissionDate", "dateOfAdmission", "currentAdmissionDate", "dateOfBirth", "dob", "gender", "sex",
  "nationality", "aadhaarNumber", "qualifications", "qualification", "sourceQualification", "enclosures", "declarationDate",
  "declarationPlace", "fee", "totalFee", "totalPaid", "dueAmount", "feeStatus", "idCardSerial", "idNumber", "studentCode",
  "category", "religion", "idMarkOne", "idMarkTwo", "lastSchool", "courseDuration", "placeOfIssue", "masterProfile", "enrollments"
].join(" ");

function normalizedStatus(value: unknown) {
  const status = text(value).toUpperCase();
  if (status === "INACTIVE" || status === "ARCHIVED") return status;
  return "ACTIVE";
}

export function isStudentDownloaded(raw: RawRecord) {
  return raw.isIdDownloaded === true || raw.isDownloaded === true || Boolean(firstText(raw.idCardNumber, raw.idCardNo));
}

export function normalizeStudentRecord(raw: RawRecord): NormalizedStudent {
  const idCardNumber = firstText(raw.idCardNumber, raw.idCardNo);
  const phoneNumbers = [...new Set([...textList(raw.phoneNumbers), ...textList(raw.mobileNumber), ...textList(raw.whatsappNumber)])];
  return {
    id: raw._id === null || raw._id === undefined ? "" : String(raw._id),
    fullName: firstText(raw.fullName, raw.applicantName, raw.name),
    applicantName: firstText(raw.applicantName, raw.fullName, raw.name),
    studentName: firstText(raw.studentName, raw.fullName, raw.name),
    fatherName: firstText(raw.fatherName, raw.fatherOrHusbandName),
    fatherOrHusbandName: firstText(raw.fatherOrHusbandName, raw.fatherName),
    phoneNumbers,
    email: firstText(raw.email),
    gender: firstText(raw.gender, raw.sex),
    sex: firstText(raw.sex, raw.gender),
    dateOfBirth: dateValue(raw.dateOfBirth) || dateValue(raw.dob),
    motherName: firstText(raw.motherName),
    aadhaarNumber: firstText(raw.aadhaarNumber),
    formNo: firstText(raw.formNo, raw.formNumber),
    registrationNoHo: firstText(raw.registrationNoHo),
    reference: firstText(raw.reference, raw.referralName, raw.marketingEmployeeName),
    declarationDate: dateValue(raw.declarationDate) || text(raw.declarationDate) || null,
    declarationPlace: firstText(raw.declarationPlace, "Islampur"),
    qualifications: Array.isArray(raw.qualifications) ? raw.qualifications : [],
    presentAddress: firstText(raw.presentAddress),
    village: firstText(raw.village),
    ward: firstText(raw.ward, raw.wardVillage),
    policeStationAlt: firstText(raw.policeStation, raw.ps),
    pin: firstText(raw.pin, raw.pincode, raw.pinCode),
    nearestLandmark: firstText(raw.nearestLandmark),
    guardianContactNumber: firstText(raw.guardianContactNumber, raw.altPhone),
    altPhone: firstText(raw.altPhone),
    qualification: firstText(raw.qualification, raw.sourceQualification),
    status: normalizedStatus(raw.status),
    createdAt: dateValue(raw.createdAt),
    regnNo: firstText(raw.regnNo),
    normalizedStCode: firstText(raw.normalizedStCode),
    studentNumber: firstText(raw.studentNumber, raw.enrollmentNo),
    formNumber: firstText(raw.formNumber, raw.formNo),
    course: firstText(raw.currentCourse, raw.courseName, raw.course, raw.courseCode),
    courseCode: firstText(raw.courseCode, raw.courseName, raw.course),
    admissionDate: dateValue(raw.admissionDate) || dateValue(raw.dateOfAdmission),
    dateOfAdmission: text(raw.dateOfAdmission),
    idCardNumber,
    idCardSerial: numericValue(raw.idCardSerial),
    isIdDownloaded: isStudentDownloaded(raw),
    idIssuedAt: dateValue(raw.idIssuedAt),
    lastDownloadedAt: dateValue(raw.lastDownloadedAt),
    photoUrl: firstText(raw.photoUrl),
    photoPublicId: firstText(raw.photoPublicId),
    photoVersion: numericValue(raw.photoVersion),
    idNumber: firstText(raw.idNumber),
    registrationNoAec: firstText(raw.registrationNoAec),
    studentCode: firstText(raw.studentCode),
    aecCode: firstText(raw.aecCode),
    category: firstText(raw.category),
    religion: firstText(raw.religion),
    nationality: firstText(raw.nationality),
    state: firstText(raw.state),
    idMarkOne: firstText(raw.idMarkOne),
    idMarkTwo: firstText(raw.idMarkTwo),
    lastSchool: firstText(raw.lastSchool),
    courseDuration: firstText(raw.courseDuration),
    signatureUrl: firstText(raw.signatureUrl),
    placeOfIssue: firstText(raw.placeOfIssue),
    enclosures: enclosureList(raw.enclosures),
    address: firstText(raw.address, raw.presentAddress, raw.permanentAddress),
    wardVillage: firstText(raw.wardVillage),
    postOffice: firstText(raw.postOffice),
    policeStation: firstText(raw.policeStation),
    district: firstText(raw.district),
    pinCode: firstText(raw.pinCode, raw.pin),
    mobileNumber: firstText(raw.mobileNumber, raw.whatsappNumber),
    currentCourse: firstText(raw.currentCourse, raw.courseName, raw.course, raw.courseCode)
  };
}

export function studentDownloadedFilter(downloaded?: string): Record<string, unknown> {
  if (downloaded === "downloaded") return { $or: [{ isIdDownloaded: true }, { isDownloaded: true }, { idCardNumber: { $nin: [null, ""] } }, { idCardNo: { $nin: [null, ""] } }] };
  if (downloaded === "not-downloaded") return { $and: [{ isIdDownloaded: { $ne: true } }, { isDownloaded: { $ne: true } }, { idCardNumber: { $in: [null, ""] } }, { idCardNo: { $in: [null, ""] } }] };
  return {};
}

export function studentSearchFilter(q: string, matchedStudentIds: unknown[] = []): Record<string, unknown> {
  const regex = new RegExp(escapeRegex(q), "i");
  const conditions: Record<string, unknown>[] = [
    { fullName: regex }, { studentName: regex }, { applicantName: regex }, { name: regex },
    { fatherName: regex }, { fatherOrHusbandName: regex }, { motherName: regex }, { aadhaarNumber: regex },
    { phoneNumbers: regex }, { mobileNumber: regex }, { studentMobile: regex }, { phone: regex },
    { guardianContactNumber: regex }, { altPhone: regex }, { whatsappNumber: regex }, { email: regex },
    { regnNo: regex }, { normalizedStCode: regex }, { studentNumber: regex }, { enrollmentNo: regex },
    { idCardNumber: regex }, { idCardNo: regex }, { formNumber: regex }, { formNo: regex },
    { registrationNoHo: regex }, { aecCode: regex }, { reference: regex }, { referralName: regex },
    { address: regex }, { presentAddress: regex }, { permanentAddress: regex }, { village: regex },
    { ward: regex }, { wardVillage: regex }, { postOffice: regex }, { policeStation: regex },
    { district: regex }, { state: regex }, { pin: regex }, { pincode: regex }, { pinCode: regex },
    { currentCourse: regex }, { courseName: regex }, { course: regex }, { courseCode: regex }, { batch: regex }
  ];
  if (matchedStudentIds.length) conditions.push({ _id: { $in: matchedStudentIds } });
  return { $or: conditions };
}

const isoDate = (value: Date | string | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export function toIdCardStudent(student: RawRecord, identifier?: IdentifierLike | null, enrollment?: EnrollmentLike | null): IdCardStudent {
  const record = normalizeStudentRecord(student);
  const registration = firstText(identifier?.code, enrollment?.registrationCode, record.regnNo, record.normalizedStCode, record.studentNumber);
  return {
    id: record.id || String(student?._id || ""),
    name: record.fullName,
    fatherName: record.fatherName,
    registration,
    regnNo: firstText(record.regnNo, record.normalizedStCode, registration),
    idCardNumber: record.idCardNumber,
    isIdDownloaded: record.isIdDownloaded,
    course: firstText(enrollment?.courseNameSnapshot, record.course) || "Course not assigned",
    courseCode: firstText(record.courseCode, record.course),
    session: "",
    admissionDate: isoDate(enrollment?.admissionDate || record.admissionDate),
    phone: firstText(record.phoneNumbers[0], record.mobileNumber),
    wardVillage: record.wardVillage,
    postOffice: record.postOffice,
    policeStation: record.policeStation,
    district: record.district,
    address: record.address,
    photoUrl: studentPhotoUrl({ ...record, photoUrl: record.photoUrl, photoPublicId: record.photoPublicId, photoVersion: record.photoVersion }, identifier?.code || registration),
    batch: firstText(enrollment?.batchNameSnapshot),
    formNo: record.formNumber,
    templateName: "",
    cardCategory: undefined
  };
}

export function toIdCardStudents(students: RawRecord[], identifiers: IdentifierLike[], enrollments: EnrollmentLike[]) {
  const identifierMap = new Map<string, IdentifierLike>();
  identifiers.forEach(item => {
    const key = String(item.studentId);
    if (!identifierMap.has(key)) identifierMap.set(key, item);
  });
  const enrollmentMap = new Map<string, EnrollmentLike>();
  enrollments.forEach(item => {
    const key = String(item.studentId);
    if (!enrollmentMap.has(key)) enrollmentMap.set(key, item);
  });
  return students.map(student => {
    const key = String(student._id);
    return toIdCardStudent(student, identifierMap.get(key), enrollmentMap.get(key));
  });
}
