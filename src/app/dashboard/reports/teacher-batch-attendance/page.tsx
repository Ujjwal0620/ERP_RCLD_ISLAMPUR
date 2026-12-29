import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { todayIstDate } from "@/lib/ist-date";
import Employee from "@/models/Employee";
import TeacherBatchAttendanceRegister from "@/components/reports/TeacherBatchAttendanceRegister";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export default async function TeacherBatchAttendancePage() {
  await requirePermission("reports.daily");
  await connectToDatabase();

  const employees = await Employee.find({ isDeleted: { $ne: true } })
    .select("_id fullName")
    .sort({ fullName: 1 })
    .lean();

  const teacherOptions = (employees as Array<{ _id: unknown; fullName?: string }>)
    .map((emp) => ({ id: String(emp._id), name: String(emp.fullName || "").trim() }))
    .filter((emp) => emp.name);

  return <TeacherBatchAttendanceRegister initialDate={todayIstDate()} teacherOptions={teacherOptions} />;
}
