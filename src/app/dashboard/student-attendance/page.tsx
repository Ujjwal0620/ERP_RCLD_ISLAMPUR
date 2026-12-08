import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import StudentAttendance from "@/models/StudentAttendance";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePermission("courses.manage");
  await connectToDatabase();
  const records = await StudentAttendance.find({}).sort({ date: -1, createdAt: -1 }).limit(100).lean();

  return <section className="page-stack">
    <div className="erp-card">
      <div className="erp-card-head">
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>Academics</p>
          <h2 style={{ margin: "4px 0" }}>Student Attendance</h2>
          <p style={{ margin: 0 }}>Batch-wise academic attendance records. (Employee attendance remains separate under Operations.)</p>
        </div>
        <Link href="/dashboard/batches" className="secondary-action">Open Batches</Link>
      </div>
      <div className="student-table-wrap"><table className="student-table">
        <thead><tr><th>Date</th><th>Batch</th><th>Subject</th><th>Present</th><th>Absent</th><th>Late</th><th>Leave</th><th>Total</th><th></th></tr></thead>
        <tbody>{records.map((r) => {
          const rows = Array.isArray(r.records) ? r.records as Array<{ status?: string }> : [];
          const count = (s: string) => rows.filter((x) => String(x.status || "") === s).length;
          return <tr key={String(r._id)}>
            <td className="tabular-nums">{String(r.date || "")}</td>
            <td><b>{String(r.batchCode || "")}</b> <span className="muted">{String(r.batchName || "")}</span></td>
            <td>{String(r.subject || "—")}</td>
            <td className="tabular-nums">{count("PRESENT")}</td>
            <td className="tabular-nums">{count("ABSENT")}</td>
            <td className="tabular-nums">{count("LATE")}</td>
            <td className="tabular-nums">{count("LEAVE")}</td>
            <td className="tabular-nums">{rows.length}</td>
            <td>{r.batchId ? <Link className="table-link" href={`/dashboard/batches/${String(r.batchId)}`}>Open batch</Link> : null}</td>
          </tr>;
        })}</tbody>
      </table></div>
      {!records.length && <p className="empty-copy">No student attendance records yet. Open a batch and save attendance.</p>}
    </div>
  </section>;
}
