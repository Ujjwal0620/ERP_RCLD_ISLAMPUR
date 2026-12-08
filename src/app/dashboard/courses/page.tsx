import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import CourseCatalogManager, { type CourseRow } from "@/components/courses/CourseCatalogManager";
import Course from "@/models/Course";
import Subject from "@/models/Subject";
import CourseContent from "@/models/CourseContent";
import Student from "@/models/Student";
import Enrollment from "@/models/Enrollment";

export const dynamic = "force-dynamic";

export default async function CoursesPage() {
  let denied = false;
  try {
    await requirePermission("courses.read");
  } catch {
    denied = true;
  }

  if (denied) {
    return <section>
      <div className="page-heading"><div><span className="eyebrow">ACADEMICS</span><h1>Courses</h1></div></div>
      <div className="notice-panel"><b>Access restricted</b><p>Your account does not have permission to view the course catalogue.</p></div>
    </section>;
  }

  await connectToDatabase();
  const courses = await Course.find({ branchId: "ISLAMPUR" }).sort({ active: -1, code: 1 }).lean();
  const codes = courses.map((c) => String(c.code || "").toUpperCase()).filter(Boolean);
  const [subjectCounts, syllabusCounts, studentCounts, enrollmentCounts] = codes.length ? await Promise.all([
    Subject.aggregate([{ $match: { branchId: "ISLAMPUR", courseCode: { $in: codes } } }, { $group: { _id: "$courseCode", count: { $sum: 1 } } }]),
    CourseContent.aggregate([{ $match: { branchId: "ISLAMPUR", courseCode: { $in: codes } } }, { $group: { _id: "$courseCode", count: { $sum: 1 } } }]),
    Student.aggregate([{ $match: { $or: [{ courseCode: { $in: codes } }, { course: { $in: codes } }] } }, { $group: { _id: { $toUpper: { $ifNull: ["$courseCode", "$course"] } }, count: { $sum: 1 } } }]),
    Enrollment.aggregate([{ $match: { status: "ACTIVE", courseNameSnapshot: { $in: courses.flatMap((c) => [String(c.code || ""), String(c.name || "")]).filter(Boolean) } } }, { $group: { _id: "$courseNameSnapshot", count: { $sum: 1 } } }]),
  ]) : [[], [], [], []];
  const countsByCode: Record<string, { subjects: number; syllabus: number; students: number; enrollments: number }> = {};
  const ensure = (code: string) => (countsByCode[code] ??= { subjects: 0, syllabus: 0, students: 0, enrollments: 0 });
  for (const row of subjectCounts as Array<{ _id: string; count: number }>) ensure(String(row._id || "").toUpperCase()).subjects = row.count;
  for (const row of syllabusCounts as Array<{ _id: string; count: number }>) ensure(String(row._id || "").toUpperCase()).syllabus = row.count;
  for (const row of studentCounts as Array<{ _id: string; count: number }>) ensure(String(row._id || "").toUpperCase()).students = row.count;
  const byName = new Map(courses.map((c) => [String(c.name || "").toLowerCase(), String(c.code || "").toUpperCase()]));
  const byCode = new Map(courses.map((c) => [String(c.code || "").toLowerCase(), String(c.code || "").toUpperCase()]));
  for (const row of enrollmentCounts as Array<{ _id: string; count: number }>) {
    const key = String(row._id || "").toLowerCase();
    const code = byCode.get(key) || byName.get(key);
    if (code) ensure(code).enrollments += row.count;
  }

  const rows: CourseRow[] = courses.map((course) => {
    const code = String(course.code ?? "").toUpperCase();
    return {
      id: String(course._id),
      code,
      name: String(course.name ?? ""),
      category: String(course.category ?? ""),
      durationMonths: Number(course.durationMonths ?? 0),
      classesPerWeek: Number(course.classesPerWeek ?? 0),
      feeRupees: course.totalFeePaise == null ? null : Number(course.totalFeePaise) / 100,
      admissionFeeRupees: Number(course.admissionFeePaise ?? 0) / 100,
      registrationFeeRupees: Number(course.registrationFeePaise ?? 0) / 100,
      idCardFeeRupees: Number(course.idCardFeePaise ?? 0) / 100,
      labChargeRupees: Number(course.labChargePaise ?? 0) / 100,
      otherChargeRupees: Number(course.otherChargePaise ?? 0) / 100,
      installmentCount: Number(course.installmentCount ?? 0),
      installmentAmountRupees: Number(course.installmentAmountPaise ?? 0) / 100,
      durationLabel: String(course.durationLabel ?? ""),
      description: String((course as Record<string, unknown>).description ?? ""),
      requiredSkills: Array.isArray(course.requiredSkills) ? course.requiredSkills.map(String) : [],
      aliases: Array.isArray((course as Record<string, unknown>).aliases) ? ((course as Record<string, unknown>).aliases as unknown[]).map(String) : [],
      active: course.active !== false,
      counts: countsByCode[code] ?? { subjects: 0, syllabus: 0, students: 0, enrollments: 0 }
    };
  });

  return <section className="page-stack">
    <div className="page-heading">
      <div><span className="eyebrow">ACADEMIC MASTER DATA</span><h1>Courses</h1><p>Course catalogue, fee defaults and installment plans for the Islampur branch.</p></div>
      <span className="date-chip">{rows.length} courses</span>
    </div>
    <CourseCatalogManager courses={rows} />
  </section>;
}
