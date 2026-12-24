import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { connectToDatabase } from "@/lib/db";
import Batch from "@/models/Batch";
import Link from "next/link";

export const runtime = "nodejs";

export default async function MyBatchesPage() {
  const user = await requireUser();
  if (user.role !== "EMPLOYEE") redirect("/dashboard");
  if (!user.employeeId) return <div className="notice-panel"><b>Employee account not linked</b><p>Contact Super Admin.</p></div>;
  await connectToDatabase();

  const batches = await Batch.find({
    $or: [{ facultyId: user.employeeId }, { facultyIds: user.employeeId }, { createdByEmployeeId: user.employeeId }, { createdByUserId: user.id }],
  }).select("code name courseCode courseName status room schedule startDate endDate capacity").sort({ status: 1, createdAt: -1 }).lean();

  return <div style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">MY BATCHES</span>
        <h1>Assigned Batches</h1>
        <p>Only batches assigned to you (or created by you) are shown.</p>
      </div>
    </div>

    <section className="panel">
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Batch</th><th>Course</th><th>Status</th><th>Room</th><th>Schedule</th><th>Action</th></tr></thead>
          <tbody>
            {(batches as Array<Record<string, unknown>>).map((b) => {
              const schedule = Array.isArray(b.schedule) ? (b.schedule as Array<Record<string, unknown>>) : [];
              const summary = schedule.slice(0, 3).map((s) => `${String(s.day || "")} ${String(s.startTime || "")}-${String(s.endTime || "")}`).join(", ");
              return <tr key={String(b._id)}>
                <td><b>{String(b.code || "—")}</b><div style={{ fontSize: 12, color: "var(--muted)" }}>{String(b.name || "")}</div></td>
                <td>{String(b.courseName || b.courseCode || "—")}</td>
                <td>{String(b.status || "—")}</td>
                <td>{String(b.room || "—")}</td>
                <td style={{ fontSize: 12 }}>{summary || "No schedule"}{schedule.length > 3 ? ` +${schedule.length - 3} more` : ""}</td>
                <td><Link href={`/employee/batches/${String(b._id)}`} className="ghost-btn">Open</Link></td>
              </tr>;
            })}
            {!batches.length && <tr><td colSpan={6} style={{ padding: 18, color: "var(--muted)" }}>No assigned batches found.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  </div>;
}
