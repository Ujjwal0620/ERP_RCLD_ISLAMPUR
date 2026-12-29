import { requireUser } from "@/lib/auth";
import mongoose from "mongoose";
import Link from "next/link";
import { connectToDatabase } from "@/lib/db";
import Employee from "@/models/Employee";
import EmployeeTask from "@/models/EmployeeTask";
import EmployeeAttendance from "@/models/EmployeeAttendance";
import { todayIstDate } from "@/lib/ist-date";
import { loadEmployeeDayBatches } from "@/lib/employee/day-batches";
import DailyStudentSummaryCard from "@/components/reports/DailyStudentSummaryCard";
import EmployeeWelcomeBanner from "@/components/employee/EmployeeWelcomeBanner";
import EmployeeDayBatches from "@/components/employee/EmployeeDayBatches";
import { ArrowRight, CheckCircle2, ListTodo, CalendarDays, Users, ClipboardCheck } from "lucide-react";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

function fmtIstTime(d?: Date | string | null) {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

const TASK_STATUS: Record<string, string> = {
  PENDING: "Not Started",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  ON_HOLD: "On Hold",
};

const PRIORITY_LABEL: Record<string, string> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  URGENT: "Urgent",
};

export default async function EmployeeHomePage() {
  const user = await requireUser();
  if (user.role !== "EMPLOYEE") return null;
  if (!user.employeeId || !mongoose.isValidObjectId(user.employeeId)) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900 shadow-sm">
        <h1 className="text-lg font-extrabold">Employee account not linked</h1>
        <p className="mt-1 text-sm">Your login is not linked to an employee record. Contact Super Admin to get access.</p>
      </div>
    );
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

  const kpis = [
    { label: "Today's Tasks", value: `${completedToday} / ${(tasksToday as Array<Record<string, unknown>>).length}`, note: "Completed / Total", icon: CheckCircle2, tone: "text-blue-700 bg-blue-50" },
    { label: "Pending Tasks", value: pendingCount, note: "Needs your action", icon: ListTodo, tone: "text-amber-700 bg-amber-50" },
    { label: "Today's Batches", value: dayBatches.items.length, note: `${dayBatches.weekday} · IST`, icon: CalendarDays, tone: "text-indigo-700 bg-indigo-50" },
    { label: "Listed Seats", value: dayBatches.items.reduce((s, b) => s + b.listed, 0), note: "Across today's batches", icon: Users, tone: "text-teal-700 bg-teal-50" },
    { label: "Month Attendance", value: `${monthPresent} / ${(monthAttendance as Array<Record<string, unknown>>).length}`, note: "Present / Marked days", icon: ClipboardCheck, tone: "text-emerald-700 bg-emerald-50" },
  ];

  return <div className="space-y-5">
    <EmployeeWelcomeBanner
      name={String(emp?.fullName || user.name)}
      employeeCode={String(emp?.employeeId || "")}
      designation={String(emp?.designation || "Employee")}
      department={String(emp?.department || "RCLD Islampur")}
      initialStatus={attStatus}
      initialPunchIn={att?.punchIn ? new Date(att.punchIn as string | Date).toISOString() : ""}
      initialPunchOut={att?.punchOut ? new Date(att.punchOut as string | Date).toISOString() : ""}
    />

    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {kpis.map((kpi) => {
        const Icon = kpi.icon;
        return (
          <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{kpi.label}</span>
              <span className={`rounded-lg p-1.5 ${kpi.tone}`}><Icon size={15} /></span>
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#102a43]">{kpi.value}</div>
            <div className="mt-0.5 text-[11px] font-semibold text-slate-500">{kpi.note}</div>
          </div>
        );
      })}
    </div>

    <DailyStudentSummaryCard scope="employee" initialDate={today} />

    <EmployeeDayBatches initialDate={today} />

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
        <div>
          <h2 className="text-base font-extrabold text-[#102a43]">Actionable Tasks</h2>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">Assigned by Super Admin or Office Admin · {pendingCount} open across all dates</p>
        </div>
        <Link href="/employee/tasks" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#102a43] hover:bg-slate-50">
          All Tasks <ArrowRight size={14} />
        </Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="bg-[#eaf1f8] text-[11px] font-extrabold uppercase tracking-wider text-[#102a43]">
            <tr>
              <th className="px-4 py-2.5">Task</th>
              <th className="px-4 py-2.5">Priority</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">Time</th>
              <th className="px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {actionableTasks.map((t) => {
              const priority = String(t.priority || "MEDIUM").toUpperCase();
              const status = String(t.status || "").replace("_", " ");
              return <tr key={String(t._id)} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="font-bold text-[#102a43]">{String(t.title || "")}</div>
                  <div className="text-xs text-slate-500">{String(t.category || "General")}</div>
                </td>
                <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${priority === "HIGH" || priority === "URGENT" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-700"}`}>{PRIORITY_LABEL[priority] || priority}</span></td>
                <td className="px-4 py-3"><span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">{TASK_STATUS[status] || status}</span></td>
                <td className="px-4 py-3 text-xs font-semibold text-slate-600">{t.allDay ? "All day" : `${String(t.startTime || "")} – ${String(t.endTime || "")}`}</td>
                <td className="px-4 py-3 text-right"><Link href={`/employee/tasks?task=${String(t._id)}`} className="inline-flex rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold text-[#102a43] hover:bg-slate-50">Update</Link></td>
              </tr>;
            })}
            {!actionableTasks.length ? <tr><td colSpan={5} className="px-4 py-8 text-center text-sm font-semibold text-slate-500">No open tasks for today. Great work!</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  </div>;
}
