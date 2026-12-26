import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import {
  STUDENT_LIST_FIELDS,
  normalizeStudentRecord,
  studentDownloadedFilter,
  toIdCardStudents,
} from "@/lib/id-card-data";
import { formatNumber } from "@/lib/format";
import { getCourseOptions } from "@/lib/course-options";
import { endOfIstDayExclusive, startOfIstDay } from "@/lib/ist-date";
import { firstStCode } from "@/lib/import/canonical";
import StudentsDirectoryTable from "@/components/students/StudentsDirectoryTable";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import Batch from "@/models/Batch";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

type SearchParams = {
  q?: string;
  status?: string;
  course?: string;
  page?: string;
  limit?: string;
  downloaded?: string;
  gender?: string;
  feeStatus?: string;
  photoStatus?: string;
  dataHealth?: string;
  from?: string;
  to?: string;
  sort?: string;
};
const PAGE_SIZES = [30, 60, 100];

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  try {
    await requirePermission("students.read");
  } catch {
    return (
      <div className="notice-panel">
        <b>Access restricted</b>
        <p>You do not have permission to view student records.</p>
      </div>
    );
  }

  const params = await searchParams;
  const q = (params.q || "").trim().slice(0, 100);
  const status = ["ACTIVE", "INACTIVE", "ARCHIVED"].includes(
    params.status || "",
  )
    ? params.status!
    : "";
  const course = (params.course || "").trim().slice(0, 160);
  const gender = ["M", "F", "OTHER"].includes(params.gender || "")
    ? params.gender!
    : "";
  const feeStatus = ["mapped", "no-fees"].includes(params.feeStatus || "")
    ? params.feeStatus!
    : "";
  const photoStatus = ["has", "missing"].includes(params.photoStatus || "")
    ? params.photoStatus!
    : "";
  const dataHealth = ["complete", "incomplete"].includes(
    params.dataHealth || "",
  )
    ? params.dataHealth!
    : "";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(params.from || "")
    ? params.from!
    : "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(params.to || "") ? params.to! : "";
  const downloaded =
    params.downloaded === "downloaded" || params.downloaded === "not-downloaded"
      ? params.downloaded
      : "";
  const sort = ["newest", "oldest", "stCode", "name", "fees"].includes(
    params.sort || "",
  )
    ? params.sort!
    : "newest";
  const requestedPage = Math.max(
    1,
    Math.min(100000, Number.parseInt(params.page || "1", 10) || 1),
  );
  const requestedLimit = Number.parseInt(params.limit || "30", 10);
  const limit = PAGE_SIZES.includes(requestedLimit) ? requestedLimit : 30;

  await connectToDatabase();

  const filter: Record<string, unknown> =
    status === "ARCHIVED"
      ? { status: "ARCHIVED" }
      : status === "INACTIVE"
        ? { status: "INACTIVE" }
        : status === "ACTIVE"
          ? { status: { $in: ["ACTIVE", "Registered"] } }
          : { status: { $ne: "ARCHIVED" } };
  const clauses: Record<string, unknown>[] = [];
  if (q) {
    const regex = new RegExp(escapeRegex(q), "i");
    const matched = await StudentIdentifier.find({
      $or: [{ normalizedCode: regex }, { code: regex }],
    })
      .select("studentId")
      .limit(500)
      .lean();
    clauses.push({
      $or: [
        { stCode: regex },
        { cleanName: regex },
        { fullName: regex },
        { studentName: regex },
        { applicantName: regex },
        { fatherName: regex },
        { primaryPhone: regex },
        { phones: regex },
        { formNo: regex },
        { course: regex },
        { studentNumber: regex },
        { _id: { $in: matched.map((item) => item.studentId) } },
      ],
    });
  }
  if (course)
    clauses.push({
      $or: [
        { currentCourse: course },
        { courseName: course },
        { course },
        { courseCode: course },
      ],
    });
  if (gender) clauses.push({ $or: [{ gender }, { sex: gender }] });
  if (feeStatus === "mapped")
    clauses.push({
      $or: [{ hasFeesMapped: true }, { feePaymentsCount: { $gt: 0 } }],
    });
  if (feeStatus === "no-fees")
    clauses.push({
      $or: [
        { hasFeesMapped: false },
        { feePaymentsCount: 0 },
        { feePaymentsCount: { $exists: false } },
      ],
    });
  if (photoStatus === "has")
    clauses.push({
      $or: [{ hasPhoto: true }, { photoUrl: { $nin: ["", null] } }],
    });
  if (photoStatus === "missing")
    clauses.push({
      $and: [
        { $or: [{ hasPhoto: false }, { hasPhoto: { $exists: false } }] },
        {
          $or: [
            { photoUrl: "" },
            { photoUrl: null },
            { photoUrl: { $exists: false } },
          ],
        },
      ],
    });
  if (dataHealth === "complete") clauses.push({ isProfileComplete: true });
  if (dataHealth === "incomplete")
    clauses.push({
      $or: [
        { isProfileComplete: false },
        { isProfileComplete: { $exists: false } },
      ],
    });
  if (from || to) {
    const range: Record<string, Date> = {};
    if (from) {
      const start = startOfIstDay(from);
      if (start) range.$gte = start;
    }
    if (to) {
      const end = endOfIstDayExclusive(to);
      if (end) range.$lt = end;
    }
    if (Object.keys(range).length) {
      clauses.push({
        $or: [{ admissionDate: range }, { dateOfAdmission: range }],
      });
    }
  }
  const downloadClause = studentDownloadedFilter(downloaded);
  if (Object.keys(downloadClause).length) clauses.push(downloadClause);
  if (clauses.length) filter.$and = clauses;

  const [courseOptions, count] = await Promise.all([
    getCourseOptions(),
    Student.countDocuments(filter),
  ]);
  const pages = Math.max(1, Math.ceil(count / limit));
  const page = Math.min(requestedPage, pages);

  const fields = [
    ...new Set([
      ...STUDENT_LIST_FIELDS.split(" ").filter(Boolean),
      "stCode",
      "stCodeNumeric",
      "cleanName",
      "primaryPhone",
      "totalFeesPaid",
      "feePaymentsCount",
      "hasFeesMapped",
      "missingFields",
      "dataIssues",
      "isProfileComplete",
      "dataStatus",
      "dob",
      "batch",
      "courseCode",
      "courseName",
      "currentCourse",
    ]),
  ];
  const projection = Object.fromEntries(fields.map((field) => [field, 1]));
  const direction: 1 | -1 = sort === "oldest" ? 1 : -1;
  const sortStage: Record<string, 1 | -1> =
    sort === "stCode"
      ? { stCodeNumeric: 1, _id: 1 }
      : sort === "name"
        ? { cleanName: 1, _id: 1 }
        : sort === "fees"
          ? { totalFeesPaid: -1, _id: -1 }
          : { _admissionSortAt: direction, stCodeNumeric: direction, _id: -1 };

  const rawStudents = await Student.aggregate([
    { $match: filter },
    {
      $addFields: {
        _admissionSortAt: { $ifNull: ["$admissionDate", "$dateOfAdmission"] },
      },
    },
    { $sort: sortStage },
    { $skip: (page - 1) * limit },
    { $limit: limit },
    { $project: projection },
  ]);
  const plainStudents = rawStudents.map(
    (item) => JSON.parse(JSON.stringify(item)) as Record<string, unknown>,
  );
  const students = plainStudents.map(normalizeStudentRecord);
  const ids = plainStudents.map((item) => item._id);
  const [codes, enrollments] = await Promise.all([
    StudentIdentifier.find({ studentId: { $in: ids } })
      .select("studentId code")
      .lean(),
    Enrollment.find({ studentId: { $in: ids }, status: "ACTIVE" })
      .select("studentId courseNameSnapshot admissionDate batchNameSnapshot")
      .lean(),
  ]);
  const cardStudents = toIdCardStudents(plainStudents, codes, enrollments).map(
    (item) => JSON.parse(JSON.stringify(item)) as typeof item,
  );
  const codesByStudent = new Map<string, string[]>();
  codes.forEach((item) => {
    const key = String(item.studentId);
    const list = codesByStudent.get(key) || [];
    if (item.code) list.push(item.code);
    codesByStudent.set(key, list);
  });

  // Resolve every batch membership of each listed student (primary + added batches).
  const batchIdsByStudent = new Map<string, string[]>();
  const batchIdsToLoad: string[] = [];
  for (const item of plainStudents) {
    const idList: string[] = [];
    const direct = String(item.batchId ?? "").trim();
    if (mongoose.isValidObjectId(direct)) idList.push(direct);
    if (Array.isArray(item.batchIds)) {
      for (const rawId of item.batchIds as unknown[]) {
        const value = String(rawId ?? "").trim();
        if (mongoose.isValidObjectId(value) && !idList.includes(value)) idList.push(value);
      }
    }
    batchIdsByStudent.set(String(item._id), idList);
    batchIdsToLoad.push(...idList);
  }
  const batchRows = batchIdsToLoad.length
    ? await Batch.find({ _id: { $in: [...new Set(batchIdsToLoad)] } })
        .select("_id code batchCode")
        .lean()
    : [];
  const codeByBatchId = new Map(
    batchRows.map((batch) => [
      String(batch._id),
      String(batch.code || batch.batchCode || "").trim().toUpperCase(),
    ]),
  );

  const rows = students.map((student, index) => {
    const raw = plainStudents[index];
    const identifierCodes = codesByStudent.get(student.id) ?? [];
    const stCode = firstStCode(
      raw?.stCode,
      raw?.normalizedStCode,
      raw?.studentNumber,
      student.regnNo,
      identifierCodes[0],
    );
    const codes = identifierCodes.length
      ? identifierCodes
      : [stCode, student.studentNumber].filter(Boolean);
    return {
      ...student,
      stCode,
      codes,
      cardStudent: cardStudents[index],
      raw,
      photoUrl: cardStudents[index]?.photoUrl || student.photoUrl,
      cleanName: String(
        raw?.cleanName ||
          student.applicantName ||
          student.fullName ||
          "Name not recorded",
      ),
      course: student.course || String(raw?.courseName || raw?.course || ""),
      batchCode:
        codeByBatchId.get(batchIdsByStudent.get(student.id)?.[0] || "") ||
        String(raw?.batchCode || "").trim().toUpperCase(),
      batchCodes: (() => {
        const list = (batchIdsByStudent.get(student.id) || [])
          .map((id) => codeByBatchId.get(id) || "")
          .filter(Boolean);
        const stored = Array.isArray(raw?.batchCodes)
          ? (raw.batchCodes as unknown[]).map((code) => String(code ?? "").trim().toUpperCase()).filter(Boolean)
          : [];
        const fallback = String(raw?.batchCode || "").trim().toUpperCase();
        return [...new Set([...list, ...stored, ...(fallback ? [fallback] : [])])];
      })(),
      admissionDate: (raw?.admissionDate || raw?.dateOfAdmission || null) as
        | string
        | Date
        | null,
      primaryPhone: String(
        raw?.primaryPhone ||
          (Array.isArray(raw?.phones) ? raw.phones[0] : "") ||
          raw?.studentMobile ||
          raw?.mobileNumber ||
          raw?.phone ||
          raw?.guardianContactNumber ||
          "",
      ),
      totalFeesPaid: Number(raw?.totalFeesPaid ?? 0),
      feePaymentsCount: Number(raw?.feePaymentsCount ?? 0),
      dataStatus: String(raw?.dataStatus || "INCOMPLETE"),
      missingFields: Array.isArray(raw?.missingFields)
        ? (raw.missingFields as string[])
        : [],
    };
  });

  const hrefFor = (nextPage: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({
      q,
      status,
      course,
      downloaded,
      gender,
      feeStatus,
      photoStatus,
      dataHealth,
      from,
      to,
      sort,
    }))
      if (value) query.set(key, value);
    if (limit !== 30) query.set("limit", String(limit));
    if (nextPage > 1) query.set("page", String(nextPage));
    const suffix = query.toString();
    return "/dashboard/students" + (suffix ? `?${suffix}` : "");
  };
  const windowEnd = Math.min(pages, Math.max(1, page - 2) + 4);
  const windowStart = Math.max(1, windowEnd - 4);
  const pageNumbers = Array.from(
    { length: windowEnd - windowStart + 1 },
    (_, index) => windowStart + index,
  );

  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">STUDENT 360 / DIRECTORY</span>
          <h1>Students</h1>
          <p>
            {formatNumber(count)} unique records · page {page} of {pages} ·
            newest admissions first
          </p>
        </div>
        <div className="student-actions">
          <Link className="primary-action" href="/dashboard/students/register">
            Register Student
          </Link>
          <Link className="secondary-action" href="/dashboard/import">
            Bulk Import
          </Link>
          <Link className="secondary-action" href="/dashboard/photos">
            Photo Manager
          </Link>
        </div>
      </div>

      <form
        className="student-filters"
        action="/dashboard/students"
        method="get"
        role="search"
      >
        <label className="student-filter-field">
          <span>Search</span>
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Reg no, name, father, phone, form no"
            maxLength={100}
          />
        </label>
        <label className="student-filter-field">
          <span>Course</span>
          <select name="course" defaultValue={course}>
            <option value="">All courses</option>
            {courseOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="student-filter-field">
          <span>Admission from</span>
          <input type="date" name="from" defaultValue={from} />
        </label>
        <label className="student-filter-field">
          <span>Admission to</span>
          <input type="date" name="to" defaultValue={to} />
        </label>
        <label className="student-filter-field">
          <span>Gender</span>
          <select name="gender" defaultValue={gender}>
            <option value="">All</option>
            <option value="M">Male</option>
            <option value="F">Female</option>
            <option value="OTHER">Other</option>
          </select>
        </label>
        <label className="student-filter-field">
          <span>Fee status</span>
          <select name="feeStatus" defaultValue={feeStatus}>
            <option value="">All</option>
            <option value="mapped">Fees mapped</option>
            <option value="no-fees">No fees yet</option>
          </select>
        </label>
        <label className="student-filter-field">
          <span>Photo</span>
          <select name="photoStatus" defaultValue={photoStatus}>
            <option value="">All</option>
            <option value="has">Has photo</option>
            <option value="missing">Missing photo</option>
          </select>
        </label>
        <label className="student-filter-field">
          <span>Data health</span>
          <select name="dataHealth" defaultValue={dataHealth}>
            <option value="">All</option>
            <option value="complete">Complete</option>
            <option value="incomplete">Incomplete / issues</option>
          </select>
        </label>
        <label className="student-filter-field">
          <span>Sort</span>
          <select name="sort" defaultValue={sort}>
            <option value="newest">D_O_A newest first</option>
            <option value="oldest">D_O_A oldest first</option>
            <option value="stCode">Registration number</option>
            <option value="name">Name</option>
            <option value="fees">Total fees paid</option>
          </select>
        </label>
        <label className="student-filter-field">
          <span>Rows</span>
          <select name="limit" defaultValue={String(limit)}>
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} per page
              </option>
            ))}
          </select>
        </label>
        <button className="primary-action" type="submit">
          Apply filters
        </button>
        <Link className="secondary-action" href="/dashboard/students">
          Clear
        </Link>
      </form>

      <form className="student-jump" action="/dashboard/students" method="get">
        <input type="hidden" name="q" value={q} />
        <input type="hidden" name="course" value={course} />
        <input type="hidden" name="sort" value={sort} />
        <input type="hidden" name="limit" value={String(limit)} />
        <label>
          Jump to page{" "}
          <input
            type="number"
            name="page"
            min={1}
            max={pages}
            defaultValue={page}
          />
        </label>
        <button className="secondary-action" type="submit">
          Go
        </button>
      </form>

      {rows.length === 0 ? (
        <div className="notice-panel">
          <b>No students found</b>
          <p>Try a different search term or clear the filters.</p>
        </div>
      ) : (
        <StudentsDirectoryTable rows={rows} />
      )}

      <div className="student-pagination">
        <span className="student-page-info">
          Showing {count ? (page - 1) * limit + 1 : 0}–
          {Math.min(page * limit, count)} of {formatNumber(count)}
        </span>
        <div className="student-page-links">
          {page > 1 ? (
            <Link className="student-page-link" href={hrefFor(page - 1)}>
              ← Previous
            </Link>
          ) : (
            <span className="student-page-link disabled">← Previous</span>
          )}
          {pageNumbers.map((number) => (
            <Link
              key={number}
              className={
                "student-page-link" + (number === page ? " active" : "")
              }
              href={hrefFor(number)}
              aria-current={number === page ? "page" : undefined}
            >
              {number}
            </Link>
          ))}
          {page < pages ? (
            <Link className="student-page-link" href={hrefFor(page + 1)}>
              Next →
            </Link>
          ) : (
            <span className="student-page-link disabled">Next →</span>
          )}
        </div>
      </div>
    </section>
  );
}
