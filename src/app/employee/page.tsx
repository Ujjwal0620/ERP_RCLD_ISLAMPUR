import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { connectToDatabase } from "@/lib/db";
import Employee from "@/models/Employee";
import Batch from "@/models/Batch";
import EmployeeTask from "@/models/EmployeeTask";
import EmployeeAttendance from "@/models/EmployeeAttendance";
import { todayIstDate } from "@/lib/ist-date";
import Link from "next/link";

export const runtime = "nodejs";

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

  const [employee, myBatches, tasksToday, pendingCount, attendance, monthAttendance] = await Promise.all([
    Employee.findById(empObjId).select("fullName employeeId department designation primaryMobile personalEmail").lean(),
    Batch.find({ $or: [{ facultyId: empObjId }, { facultyIds: empObjId }, { createdByEmployeeId: empObjId }, { createdByUserId: user.id }] }).select("code name courseName courseCode schedule room status").sort({ createdAt: -1 }).limit(200).lean(),
    EmployeeTask.find({ assignedToEmployeeId: empObjId, taskDate: today, isDeleted: { $ne: true } }).sort({ priority: -1, createdAt: -1 }).limit(50).lean(),
    EmployeeTask.countDocuments({ assignedToEmployeeId: empObjId, status: { $in: ["PENDING", "IN_PROGRESS"] }, isDeleted: { $ne: true } }),
    EmployeeAttendance.findOne({ employeeId: empObjId, date: today }).lean(),
    EmployeeAttendance.find({ employeeId: empObjId, date: { $gte: today.slice(0, 8) + "01", $lte: today } }).select("status date").lean(),
  ]);

  const todayDay = new Date().toLocaleDateString("en-US", { weekday: "long", timeZone: "Asia/Kolkata" });
  const todaysClasses = (myBatches as Array<Record<string, unknown>>).flatMap((b) =>
    (Array.isArray(b.schedule) ? b.schedule : [])
      .filter((s) => String((s as Record<string, unknown>).day || "") === todayDay)
      .map((s) => { const sl = s as Record<string, unknown>; return ({
        batchId: String(b._id), code: String(b.code || b.batchCode || ""), name: String(b.name || ""), course: String(b.courseName || b.courseCode || ""),
        startTime: String(sl.startTime || ""), endTime: String(sl.endTime || ""), room: String(sl.room || sl.workArea || b.room || ""), series: String(sl.series || ""),
      }); })
  ).sort((a, b) => a.startTime.localeCompare(b.startTime));

  const monthPresent = (monthAttendance as Array<Record<string, unknown>>).filter((a) => a.status === "Present" || a.status === "Half Day").length;
  const monthTotal = (monthAttendance as Array<Record<string, unknown>>).length;
  const completedToday = (tasksToday as Array<Record<string, unknown>>).filter((t) => t.status === "COMPLETED").length;

  const att = attendance as Record<string, unknown> | null;
  const attStatus = !att?.punchIn ? "Not Checked In" : att?.punchOut ? `Checked Out at ${fmtIstTime(att.punchOut as string | Date | null)}` : `Checked In at ${fmtIstTime(att.punchIn as string | Date | null)}`;

  return <div className="stack" style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">EMPLOYEE DASHBOARD</span>
        <h1>Welcome, {String((employee as Record<string, unknown> | null)?.fullName || user.name)}</h1>
        <p>{String((employee as Record<string, unknown> | null)?.employeeId || "")} · {String((employee as Record<string, unknown> | null)?.designation || "Employee")} · {String((employee as Record<string, unknown> | null)?.department || "RCLD Islampur")} · {todayDay}, {today}</p>
      </div>
      <span className="date-chip">{attStatus}</span>
    </div>

    <div className="metric-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
      <div className="metric-card"><span>Today&apos;s Tasks</span><strong>{completedToday} / {(tasksToday as Array<Record<string, unknown>>).length}</strong><small>Completed / Total</small></div>
      <div className="metric-card"><span>Pending Tasks</span><strong>{pendingCount}</strong><small>Needs action</small></div>
      <div className="metric-card"><span>My Batches</span><strong>{(myBatches as Array<Record<string, unknown>>).length}</strong><small>Assigned / created</small></div>
      <div className="metric-card"><span>Today&apos;s Classes</span><strong>{todaysClasses.length}</strong><small>{todayDay}</small></div>
      <div className="metric-card"><span>Month Attendance</span><strong>{monthPresent} / {monthTotal}</strong><small>Present / Marked days</small></div>
    </div>

    <section className="panel">
      <div className="panel-head"><div><h3>Today&apos;s Attendance</h3><p>Check in/out is synced with admin attendance records.</p></div><Link href="/employee/attendance" className="ghost-btn">Open Attendance</Link></div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div className="notice-panel" style={{ margin: 0, flex: 1 }}>
          <b>{attStatus}</b>
          <p>Punch In: {fmtIstTime((att?.punchIn as string | Date | null) || null)} · Punch Out: {fmtIstTime((att?.punchOut as string | Date | null) || null)} · Status: {String(att?.status || "Not marked")}</p>
        </div>
      </div>
    </section>

    <section className="panel">
      <div className="panel-head"><div><h3>Today&apos;s Classes</h3><p>From your assigned batches (IST day: {todayDay}).</p></div><Link href="/employee/batches" className="ghost-btn">My Batches</Link></div>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Time</th><th>Batch</th><th>Course</th><th>Room/Area</th><th>Action</th></tr></thead>
          <tbody>
            {todaysClasses.map((c, i) => <tr key={i}><td>{c.startTime} - {c.endTime}</td><td><b>{c.code}</b> <span style={{ color: "var(--muted)" }}>{c.name}</span></td><td>{c.course}</td><td>{c.room || "—"}</td><td><Link href={`/employee/batches/${c.batchId}`} className="ghost-btn">Open</Link></td></tr>)}
            {!todaysClasses.length && <tr><td colSpan={5} style={{ padding: 18, color: "var(--muted)" }}>No class scheduled for you today.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>

    <section className="panel">
      <div className="panel-head"><div><h3>Today&apos;s Tasks</h3><p>Assigned by Super Admin / Office Admin.</p></div><Link href="/employee/tasks" className="ghost-btn">All Tasks</Link></div>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Task</th><th>Priority</th><th>Status</th><th>Time</th><th>Action</th></tr></thead>
          <tbody>
            {(tasksToday as Array<Record<string, unknown>>).map((t) => <tr key={String(t._id)}>
              <td><b>{String(t.title || "")}</b><div style={{ color: "var(--muted)", fontSize: 12 }}>{String(t.category || "General")}</div></td>
              <td>{String(t.priority || "")}</td>
              <td>{String(t.status || "").replace("_", " ")}</td>
              <td>{t.allDay ? "All day" : `${String(t.startTime || "")} - ${String(t.endTime || "")}`}</td>
              <td><Link href={`/employee/tasks?task=${String(t._id)}`} className="ghost-btn">Update</Link></td>
            </tr>)}
            {!(tasksToday as Array<Record<string, unknown>>).length && <tr><td colSpan={5} style={{ padding: 18, color: "var(--muted)" }}>No tasks assigned for today.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  </div>;
}
