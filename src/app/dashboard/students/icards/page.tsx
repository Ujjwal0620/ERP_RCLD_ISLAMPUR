import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { STUDENT_LIST_FIELDS, studentDownloadedFilter, studentSearchFilter, toIdCardStudents } from "@/lib/id-card-data";
import { studentIdCardSortPipeline } from "@/lib/student-sort";
import StudentICardsClient from "@/components/id-card/StudentICardsClient";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";

export const dynamic = "force-dynamic";
type SearchParams = { q?: string; downloaded?: string; course?: string; page?: string; limit?: string };
const PAGE_SIZES = [25, 50, 100, 500];

export default async function StudentICardsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  try { await requirePermission("students.read"); } catch (error) { if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login"); return <div className="notice-panel"><b>Access restricted</b><p>You do not have permission to view student identity cards.</p></div>; }
  const params = await searchParams;
  const q = (params.q || "").trim().slice(0, 100);
  const downloaded = params.downloaded === "downloaded" || params.downloaded === "not-downloaded" ? params.downloaded : "";
  const course = (params.course || "").trim().slice(0, 160);
  const requestedPage = Math.max(1, Math.min(10000, Number.parseInt(params.page || "1", 10) || 1));
  const requestedLimit = Number.parseInt(params.limit || "100", 10);
  const limit = PAGE_SIZES.includes(requestedLimit) ? requestedLimit : 100;
  await connectToDatabase();

  const filter: Record<string, unknown> = { status: { $ne: "ARCHIVED" } };
  const clauses: Record<string, unknown>[] = [];
  if (q) {
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const matched = await StudentIdentifier.find({ $or: [{ normalizedCode: regex }, { code: regex }] }).select("studentId").limit(500).lean();
    clauses.push(studentSearchFilter(q, matched.map(item => item.studentId)));
  }
  if (course) {
    const matches = await Enrollment.find({ courseNameSnapshot: course, status: "ACTIVE" }).select("studentId").lean();
    clauses.push({ $or: [{ currentCourse: course }, { courseName: course }, { course }, { courseCode: course }, { _id: { $in: matches.map(item => item.studentId) } }] });
  }
  const downloadClause = studentDownloadedFilter(downloaded);
  if (Object.keys(downloadClause).length) clauses.push(downloadClause);
  if (clauses.length) filter.$and = clauses;

  const [count, enrolledCourses, directCourses] = await Promise.all([
    Student.countDocuments(filter),
    Enrollment.distinct("courseNameSnapshot", { status: "ACTIVE" }),
    Student.distinct("courseName", { status: { $ne: "ARCHIVED" } })
  ]);
  const courseOptions = [...new Set([...enrolledCourses, ...directCourses].filter(Boolean).map(String))].sort((a, b) => a.localeCompare(b));
  const pages = Math.max(1, Math.ceil(count / limit));
  const page = Math.min(requestedPage, pages);
  const students = await Student.aggregate(studentIdCardSortPipeline(filter, (page - 1) * limit, limit, STUDENT_LIST_FIELDS));
  const ids = students.map(student => student._id);
  const [identifiers, enrollments] = await Promise.all([
    StudentIdentifier.find({ studentId: { $in: ids } }).sort({ isPrimary: -1, createdAt: 1 }).lean(),
    Enrollment.find({ studentId: { $in: ids }, status: "ACTIVE" }).sort({ createdAt: -1 }).lean()
  ]);

  const hrefFor = (nextPage: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (downloaded) query.set("downloaded", downloaded);
    if (course) query.set("course", course);
    if (limit !== 100) query.set("limit", String(limit));
    if (nextPage > 1) query.set("page", String(nextPage));
    const suffix = query.toString();
    return "/dashboard/students/icards" + (suffix ? `?${suffix}` : "");
  };

  return <>
    <form className="student-filters" action="/dashboard/students/icards" method="get" role="search">
      <label className="student-filter-field"><span>Search</span><input type="search" name="q" defaultValue={q} placeholder="Name, registration or ID number"/></label>
      <label className="student-filter-field"><span>Download status</span><select name="downloaded" defaultValue={downloaded}><option value="">All students</option><option value="downloaded">Downloaded</option><option value="not-downloaded">Not downloaded</option></select></label>
      <label className="student-filter-field"><span>Course</span><select name="course" defaultValue={course}><option value="">All courses</option>{courseOptions.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
      <label className="student-filter-field"><span>Rows</span><select name="limit" defaultValue={String(limit)}>{PAGE_SIZES.map(size => <option key={size} value={size}>{size} per page</option>)}</select></label>
      <button className="primary-action" type="submit">Apply filters</button>
      {(q || downloaded || course || limit !== 100) && <Link className="secondary-action" href="/dashboard/students/icards">Clear</Link>}
    </form>
    <p className="student-page-info">{count.toLocaleString("en-IN")} records · page {page} of {pages}</p>
    <StudentICardsClient students={toIdCardStudents(students as Record<string, unknown>[], identifiers, enrollments)} />
    <div className="student-pagination">
      <span className="student-page-info">Showing {count ? (page - 1) * limit + 1 : 0}–{Math.min(page * limit, count)} of {count.toLocaleString("en-IN")}</span>
      <div className="student-page-links">
        {page > 1 ? <Link className="student-page-link" href={hrefFor(page - 1)}>← Previous</Link> : <span className="student-page-link disabled">← Previous</span>}
        {page < pages ? <Link className="student-page-link" href={hrefFor(page + 1)}>Next →</Link> : <span className="student-page-link disabled">Next →</span>}
      </div>
    </div>
  </>;
}
