import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import CourseCatalogManager, { type CourseRow } from "@/components/courses/CourseCatalogManager";
import Course from "@/models/Course";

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

  const rows: CourseRow[] = courses.map((course) => ({
    id: String(course._id),
    code: String(course.code ?? ""),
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
    requiredSkills: Array.isArray(course.requiredSkills) ? course.requiredSkills.map(String) : [],
    active: course.active !== false
  }));

  return <section className="page-stack">
    <div className="page-heading">
      <div><span className="eyebrow">ACADEMIC MASTER DATA</span><h1>Courses</h1><p>Course catalogue, fee defaults and installment plans for the Islampur branch.</p></div>
      <span className="date-chip">{rows.length} courses</span>
    </div>
    <CourseCatalogManager courses={rows} />
  </section>;
}
