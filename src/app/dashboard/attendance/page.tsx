import { requirePermission } from "@/lib/auth";
import { redirect } from "next/navigation";
import EmployeeAttendanceManager from "@/components/attendance/EmployeeAttendanceManager";

export const dynamic = "force-dynamic";


export default async function Page() {
  try {
    await requirePermission("attendance.manage_all");
  } catch {
    redirect("/employee/attendance");
  }
  return <EmployeeAttendanceManager />;
}
