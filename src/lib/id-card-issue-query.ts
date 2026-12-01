import { connectToDatabase } from "@/lib/db";
import { escapeRegex } from "@/lib/id-card-data";
import { studentPhotoUrl } from "@/lib/student-photo";
import Student from "@/models/Student";

export type IdCardIssueTab = "issued" | "pending";
export type IdCardIssueCategory = "All" | "Diploma" | "Coding for Kids";

export type IdCardIssueRow = {
  id: string;
  idCardNumber: string;
  idCardSerial: number;
  studentId: string;
  formNo: string;
  regnNo: string;
  applicantName: string;
  photoUrl: string;
  course: string;
  cardCategory: "Diploma" | "Coding for Kids";
  templateName: string;
  batch: string;
  mobile: string;
  issuedAt: string;
  lastDownloadedAt: string;
  status: "Issued" | "Pending";
};

export type IdCardIssueResult = {
  items: IdCardIssueRow[];
  total: number;
  counts: { issued: number; pending: number; diploma: number; coding: number };
  pagination: { page: number; limit: number; total: number; pages: number };
};

const PAGE_SIZES = [25, 50, 100, 500];
const CODING_COURSE = /CODING|ROBOTICS|KIDS|SCHOOL|SEM(?:ESTER)?/i;

const ISSUED_CLAUSE = {
  $or: [
    { idCardNumber: { $nin: [null, ""] } },
    { idCardNo: { $nin: [null, ""] } }
  ]
};
const PENDING_CLAUSE = {
  $and: [
    { idCardNumber: { $in: [null, ""] } },
    { idCardNo: { $in: [null, ""] } }
  ]
};

const STUDENT_FIELDS = [
  "_id", "fullName", "studentName", "applicantName", "name", "cleanName",
  "regnNo", "normalizedStCode", "stCode", "studentNumber", "enrollmentNo", "studentCode",
  "idCardNo", "idCardNumber", "idCardSerial", "isDownloaded", "isIdDownloaded", "idIssuedAt", "lastDownloadedAt",
  "photoUrl", "photoPublicId", "photoVersion",
  "course", "courseName", "courseCode", "currentCourse",
  "formNo", "formNumber", "batch",
  "mobileNumber", "primaryPhone", "studentMobile", "whatsappNumber", "phoneNumbers", "phones",
  "address", "presentAddress", "permanentAddress", "village", "postOffice", "policeStation", "district", "pin",
  "admissionDate", "dateOfAdmission"
].join(" ");

function firstText(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function dateIso(value: unknown): string {
  if (!value) return "";
  const date = new Date(value as string | number | Date);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function serialOf(value: string): number {
  const match = value.match(/(\d{1,8})$/);
  return match ? Number(match[1]) : 0;
}

function categoryOf(course: string): "Diploma" | "Coding for Kids" {
  return CODING_COURSE.test(course) ? "Coding for Kids" : "Diploma";
}

function categoryClause(category: IdCardIssueCategory) {
  if (category === "Coding for Kids") {
    return {
      $or: [
        { course: CODING_COURSE },
        { courseName: CODING_COURSE },
        { currentCourse: CODING_COURSE },
        { courseCode: CODING_COURSE }
      ]
    };
  }
  if (category === "Diploma") {
    return {
      $nor: [
        { course: CODING_COURSE },
        { courseName: CODING_COURSE },
        { currentCourse: CODING_COURSE },
        { courseCode: CODING_COURSE }
      ]
    };
  }
  return null;
}

export function normalizeIssueTab(value: string | undefined): IdCardIssueTab {
  return value === "pending" ? "pending" : "issued";
}

export function normalizeIssueCategory(value: string | undefined): IdCardIssueCategory {
  return value === "Diploma" || value === "Coding for Kids" ? value : "All";
}

export function parseIssuePage(value: string | undefined): number {
  return Math.max(1, Math.min(10000, Number.parseInt(value || "1", 10) || 1));
}

export function parseIssueLimit(value: string | undefined): number {
  const parsed = Number.parseInt(value || "100", 10);
  return PAGE_SIZES.includes(parsed) ? parsed : 100;
}

export async function queryIdCardIssues(options: {
  tab: IdCardIssueTab;
  q: string;
  category: IdCardIssueCategory;
  page: number;
  limit: number;
}): Promise<IdCardIssueResult> {
  await connectToDatabase();

  const { tab, q, category, page: requestedPage, limit } = options;
  const tabClause = tab === "issued" ? ISSUED_CLAUSE : PENDING_CLAUSE;
  const searchClause = q
    ? {
        $or: [
          { idCardNo: new RegExp(escapeRegex(q), "i") },
          { idCardNumber: new RegExp(escapeRegex(q), "i") },
          { regnNo: new RegExp(escapeRegex(q), "i") },
          { normalizedStCode: new RegExp(escapeRegex(q), "i") },
          { stCode: new RegExp(escapeRegex(q), "i") },
          { fullName: new RegExp(escapeRegex(q), "i") },
          { applicantName: new RegExp(escapeRegex(q), "i") },
          { name: new RegExp(escapeRegex(q), "i") },
          { formNo: new RegExp(escapeRegex(q), "i") },
          { formNumber: new RegExp(escapeRegex(q), "i") },
          { mobileNumber: new RegExp(escapeRegex(q), "i") },
          { primaryPhone: new RegExp(escapeRegex(q), "i") },
          { course: new RegExp(escapeRegex(q), "i") },
          { courseName: new RegExp(escapeRegex(q), "i") }
        ]
      }
    : null;
  const categoryFilter = categoryClause(category);

  const baseClauses = [searchClause].filter(Boolean) as Record<string, unknown>[];
  const filteredClauses = [...baseClauses, ...(categoryFilter ? [categoryFilter] : [])];

  const countQuery = (withTab: boolean) => ({
    ...(withTab ? { $and: [tabClause, ...filteredClauses] } : filteredClauses.length ? { $and: filteredClauses } : {})
  });

  const [total, issued, pending, diploma, coding] = await Promise.all([
    Student.countDocuments(countQuery(true)),
    Student.countDocuments({ $and: [ISSUED_CLAUSE, ...baseClauses] }),
    Student.countDocuments({ $and: [PENDING_CLAUSE, ...baseClauses] }),
    Student.countDocuments({ $and: [tabClause, ...baseClauses, categoryClause("Diploma")!] }),
    Student.countDocuments({ $and: [tabClause, ...baseClauses, categoryClause("Coding for Kids")!] })
  ]);

  const pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(requestedPage, pages);

  const docs = await Student.find(countQuery(true))
    .select(STUDENT_FIELDS)
    .sort(tab === "issued"
      ? { idCardSerial: 1, idCardNumber: 1, _id: 1 }
      : { admissionDate: -1, dateOfAdmission: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();

  const items: IdCardIssueRow[] = docs.map((raw) => {
    const record = raw as Record<string, unknown>;
    const idCardNumber = firstText(record.idCardNumber, record.idCardNo);
    const regnNo = firstText(record.regnNo, record.normalizedStCode, record.stCode, record.studentNumber, record.enrollmentNo, record.studentCode);
    const applicantName = firstText(record.fullName, record.applicantName, record.name, record.studentName, record.cleanName) || "Name not recorded";
    const course = firstText(record.currentCourse, record.courseName, record.course, record.courseCode);
    const mobile = firstText(
      record.mobileNumber,
      record.primaryPhone,
      record.studentMobile,
      record.whatsappNumber,
      Array.isArray(record.phoneNumbers) ? record.phoneNumbers[0] : "",
      Array.isArray(record.phones) ? record.phones[0] : ""
    );
    const photoUrl = firstText(record.photoUrl) || studentPhotoUrl({
      photoUrl: firstText(record.photoUrl) || null,
      photoPublicId: firstText(record.photoPublicId) || null,
      normalizedStCode: firstText(record.normalizedStCode) || null,
      regnNo: regnNo || null,
      studentNumber: firstText(record.studentNumber) || null,
      photoVersion: record.photoVersion as number | string | null
    }, regnNo);

    return {
      id: String(record._id),
      idCardNumber,
      idCardSerial: Number(record.idCardSerial) || serialOf(idCardNumber),
      studentId: String(record._id),
      formNo: firstText(record.formNo, record.formNumber),
      regnNo,
      applicantName,
      photoUrl,
      course: course || "Course not assigned",
      cardCategory: categoryOf(course),
      templateName: "",
      batch: firstText(record.batch),
      mobile,
      issuedAt: tab === "issued" ? dateIso(record.idIssuedAt) : "",
      lastDownloadedAt: tab === "issued" ? dateIso(record.lastDownloadedAt) : "",
      status: tab === "issued" ? "Issued" : "Pending"
    };
  });

  return {
    items,
    total,
    counts: { issued, pending, diploma, coding },
    pagination: { page, limit, total, pages }
  };
}
