import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { connectToDatabase } from "@/lib/db";
import Employee from "@/models/Employee";
import EmployeeTask from "@/models/EmployeeTask";
import EmployeeAttendance from "@/models/EmployeeAttendance";
import { todayIstDate } from "@/lib/ist-date";
import { loadEmployeeDayBatches } from "@/lib/employee/day-batches";
import DailyStudentSummaryCard from "@/components/reports/DailyStudentSummaryCard";
import EmployeeWelcomeBanner from "@/components/employee/EmployeeWelcomeBanner";
import EmployeeDayBatches from "@/components/employee/EmployeeDayBatches";
import Link from "next/link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

function fmtIstTime(d?: Date | string | null) {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export default async function EmployeeHomePage() {
  const user = await requireUser();
  if (user.role !== "EMPLOYEE") redirect("/dashboard");
  if (!user.employeeId) {
    return <div className="notice-panel"><b>Employee account not linked</b><p>Your login is not linked to an employee record. Contact Super Admin.</p></div>;
  }
  await connectToDatabase();
  const today = todayIstDate();
  const empObjId = user.employeeId;

  const [employee, dayBatches, tasksToday, pendingCount, attendance, monthAttendance] = await Promise.all([
    Employee.findById(empObjId).select("fullName employeeId department designation primaryMobile personalEmail").lean(),
    loadEmployeeDayBatches({ user, date: today }),
    EmployeeTask.find({ assignedToEmployeeId: empObjId, taskDate: today, isDeleted: { $ne: true } }).sort({ priority: -1, createdAt: -1 }).limit(50).lean(),
    EmployeeTask.countDocuments({ assignedToEmployeeId: empObjId, status: { $in: ["PENDING", "IN_PROGRESS"] }, isDeleted: { $ne: true } }),
    EmployeeAttendance.findOne({ employeeId: empObjId, date: today }).lean(),
    EmployeeAttendance.find({ employeeId: empObjId, date: { $gte: today.slice(0, 8) + "01", $lte: today } }).select("status date").lean(),
  ]);

  const emp = employee as Record<string, unknown> | null;
  const monthPresent = (monthAttendance as Array<Record<string, unknown>>).filter((a) => a.status === "Present" || a.status === "Half Day").length;
  const completedToday = (tasksToday as Array<Record<string, unknown>>).filter((t) => t.status === "COMPLETED").length;
  const att = attendance as Record<string, unknown> | null;
  const attStatus = !att?.punchIn ? "Not Checked In" : att?.punchOut ? `Checked Out at ${fmtIstTime(att.punchOut as string | Date | null)}` : `Checked In at ${fmtIstTime(att.punchIn as string | Date | null)}`;
  const actionableTasks = (tasksToday as Array<Record<string, unknown>>).filter((t) => t.status !== "COMPLETED").slice(0, 6);

  return <div className="stack" style={{ display: "grid", gap: 16 }}>
    <EmployeeWelcomeBanner
      name={String(emp?.fullName || user.name)}
      employeeCode={String(emp?.employeeId || "")}
      designation={String(emp?.designation || "Employee")}
      department={String(emp?.department || "RCLD Islampur")}
      initialStatus={attStatus}
      initialPunchIn={att?.punchIn ? new Date(att.punchIn as string | Date).toISOString() : ""}
      initialPunchOut={att?.punchOut ? new Date(att.punchOut as string | Date).toISOString() : ""}
    />

    <div className="kpi-strip" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
      <div className="kpi-card"><span>Today&apos;s Tasks</span><strong>{completedToday} / {(tasksToday as Array<Record<string, unknown>>).length}</strong><small>Completed / Total</small></div>
      <div className="kpi-card"><span>Pending Tasks</span><strong>{pendingCount}</strong><small>Needs action</small></div>
      <div className="kpi-card"><span>Today&apos;s Batches</span><strong>{dayBatches.items.length}</strong><small>{dayBatches.weekday} · IST</small></div>
      <div className="kpi-card"><span>Listed Seats</span><strong>{dayBatches.items.reduce((s, b) => s + b.listed, 0)}</strong><small>Across today&apos;s batches</small></div>
      <div className="kpi-card"><span>Month Attendance</span><strong>{monthPresent} / {(monthAttendance as Array<Record<string, unknown>>).length}</strong><small>Present / Marked days</small></div>
    </div>

    <DailyStudentSummaryCard scope="employee" initialDate={today} />

    <EmployeeDayBatches initialDate={today} />

    <section className="panel">
      <div className="panel-head"><div><h3>Actionable Tasks</h3><p>Assigned by Super Admin / Office Admin · {pendingCount} open across all dates.</p></div><Link href="/employee/tasks" className="ghost-btn">All Tasks</Link></div>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Task</th><th>Priority</th><th>Status</th><th>Time</th><th>Action</th></tr></thead>
          <tbody>
            {actionableTasks.map((t) => <tr key={String(t._id)}>
              <td><b>{String(t.title || "")}</b><div style={{ color: "var(--muted)", fontSize: 12 }}>{String(t.category || "General")}</div></td>
              <td>{String(t.priority || "")}</td>
              <td>{String(t.status || "").replace("_", " ")}</td>
              <td>{t.allDay ? "All day" : `${String(t.startTime || "")} - ${String(t.endTime || "")}`}</td>
              <td><Link href={`/employee/tasks?task=${String(t._id)}`} className="ghost-btn">Update</Link></td>
            </tr>)}
            {!actionableTasks.length && <tr><td colSpan={5} style={{ padding: 18, color: "var(--muted)" }}>No open tasks for today.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  </div>;
}
