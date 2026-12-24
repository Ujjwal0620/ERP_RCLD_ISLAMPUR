import { requireUser } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { connectToDatabase } from "@/lib/db";
import Batch from "@/models/Batch";
import Link from "next/link";
import EmployeeBatchAttendancePanel from "./EmployeeBatchAttendancePanel";

export const runtime = "nodejs";

export default async function MyBatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user.role !== "EMPLOYEE") redirect("/dashboard");
  if (!user.employeeId) return <div className="notice-panel"><b>Employee account not linked</b><p>Contact Super Admin.</p></div>;
  const { id } = await params;
  await connectToDatabase();
  const batch = await Batch.findById(id).lean() as Record<string, unknown> | null;
  if (!batch) notFound();

  const allowed = String(batch.facultyId || "") === String(user.employeeId)
    || (Array.isArray(batch.facultyIds) && (batch.facultyIds as unknown[]).map(String).includes(String(user.employeeId)))
    || String(batch.createdByEmployeeId || "") === String(user.employeeId)
    || String(batch.createdByUserId || "") === String(user.id);

  if (!allowed) return <div className="notice-panel"><b>Access denied</b><p>You can only view batches assigned to you.</p></div>;

  const schedule = Array.isArray(batch.schedule) ? (batch.schedule as Array<Record<string, unknown>>) : [];

  return <div style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">MY BATCH</span>
        <h1>{String(batch.code || "Batch")} — {String(batch.name || "")}</h1>
        <p>{String(batch.courseName || batch.courseCode || "")} · {String(batch.status || "")} · Room: {String(batch.room || "—")}</p>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <Link className="ghost-btn" href={`/dashboard/batches/${String(batch._id)}/batch-sheet`} target="_blank">Printable Batch Sheet</Link>
        <Link className="ghost-btn" href="/employee/batches">Back</Link>
      </div>
    </div>

    <section className="panel">
      <div className="panel-head"><div><h3>Weekly Schedule</h3><p>Batch timetable slots.</p></div></div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Day</th><th>Start</th><th>End</th><th>Room/Area</th><th>Series</th><th>Faculty</th></tr></thead><tbody>
        {schedule.map((s, i) => <tr key={i}><td>{String(s.day || "")}</td><td>{String(s.startTime || "")}</td><td>{String(s.endTime || "")}</td><td>{String(s.room || s.workArea || batch.room || "—")}</td><td>{String(s.series || "—")}</td><td>{String(s.facultyName || batch.facultyName || "—")}</td></tr>)}
        {!schedule.length && <tr><td colSpan={6} style={{ padding: 16, color: "var(--muted)" }}>No schedule slots.</td></tr>}
      </tbody></table></div>
    </section>

    <EmployeeBatchAttendancePanel batchId={String(batch._id)} />
  </div>;
}
