import mongoose from "mongoose";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Employee from "@/models/Employee";
import Batch from "@/models/Batch";
import EmployeeAttendance from "@/models/EmployeeAttendance";
import EmployeeTask from "@/models/EmployeeTask";
import { publicEmployee } from "@/lib/employee-normalize";
import EmployeeProfile from "@/components/employees/EmployeeProfile";

export const dynamic = "force-dynamic";

async function findEmployee(identifier: string) {
  const decoded = decodeURIComponent(identifier);
  if (mongoose.isValidObjectId(decoded)) {
    const byId = await Employee.findOne({ _id: decoded, isDeleted: false }).lean();
    if (byId) return byId;
  }
  return Employee.findOne({ employeeId: decoded.trim().toUpperCase(), isDeleted: false }).lean();
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default async function EmployeeProfilePage({ params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("employees.read");
  } catch {
    return (
      <div className="notice-panel">
        <b>Access restricted</b>
        <p>You do not have permission to view employee records.</p>
      </div>
    );
  }

  const { id } = await params;
  await connectToDatabase();
  const employee = await findEmployee(id);
  if (!employee) notFound();

  const emp = employee as Record<string, unknown>;
  const empId = emp._id;
  const empCode = String(emp.employeeId || "");
  const scheduleMemberClauses: Record<string, unknown>[] = [
    { facultyId: empId },
    { facultyIds: empId },
    { "schedule.facultyId": String(empId) },
  ];
  if (empCode) scheduleMemberClauses.push({ "schedule.facultyId": empCode });

  const [batches, attendance, tasks] = await Promise.all([
    Batch.find({
      active: { $ne: false },
      status: { $nin: ["COMPLETED", "CANCELLED"] },
      $or: scheduleMemberClauses,
    })
      .select("code batchCode name series courseName schedule facultyName status")
      .sort({ createdAt: -1 })
      .limit(80)
      .lean(),
    EmployeeAttendance.find({ employeeId: empId })
      .sort({ date: -1 })
      .limit(60)
      .select("date status punchIn punchOut totalMinutes")
      .lean(),
    EmployeeTask.find({ assignedToEmployeeId: empId, isDeleted: { $ne: true } })
      .sort({ taskDate: -1, createdAt: -1 })
      .limit(60)
      .select("title category priority status taskDate allDay startTime endTime")
      .lean(),
  ]);

  const batchRows = (batches as Array<Record<string, unknown>>).map((batch) => {
    const schedule = Array.isArray(batch.schedule) ? (batch.schedule as Array<Record<string, unknown>>) : [];
    const days = [...new Set(schedule.map((slot) => String(slot.day || "").trim()).filter(Boolean))];
    const times = [...new Set(schedule.map((slot) => [slot.startTime, slot.endTime].filter(Boolean).join("–")).filter((t) => t !== "–" && t))];
    return {
      id: String(batch._id),
      code: String(batch.code || batch.batchCode || "").trim().toUpperCase(),
      name: String(batch.name || ""),
      series: Array.isArray(batch.series) ? (batch.series as unknown[]).map(String) : [],
      courseName: String(batch.courseName || ""),
      days,
      timing: times.join(", "),
      status: String(batch.status || ""),
    };
  });

  const attendanceRows = (attendance as Array<Record<string, unknown>>).map((row) => ({
    date: String(row.date || ""),
    status: String(row.status || ""),
    punchIn: iso(row.punchIn),
    punchOut: iso(row.punchOut),
  }));

  const taskRows = (tasks as Array<Record<string, unknown>>).map((row) => ({
    id: String(row._id),
    title: String(row.title || ""),
    category: String(row.category || "General"),
    priority: String(row.priority || "MEDIUM"),
    status: String(row.status || "PENDING"),
    taskDate: String(row.taskDate || ""),
    allDay: row.allDay !== false,
    startTime: String(row.startTime || ""),
    endTime: String(row.endTime || ""),
  }));

  return (
    <EmployeeProfile
      employee={publicEmployee(emp, { maskSensitive: false })}
      batches={batchRows}
      attendance={attendanceRows}
      tasks={taskRows}
    />
  );
}
