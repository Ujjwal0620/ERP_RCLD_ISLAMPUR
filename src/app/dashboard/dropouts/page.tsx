import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import StudentMovementLog from "@/models/StudentMovementLog";
import Student from "@/models/Student";
import Batch from "@/models/Batch";
import Link from "next/link";
import DropoutActions from "@/components/students/DropoutActions";
import { formatBatchOptionLabel } from "@/lib/academics/batch-option";
import { type BatchLike, countBatchStudentsForMany } from "@/lib/academics/student-batches";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePermission("courses.manage");
  await connectToDatabase();

  const [logs, batches] = await Promise.all([
    StudentMovementLog.find({ action: { $in: ["DROPPED_OUT", "REJOINED"] } }).sort({ createdAt: -1 }).limit(200).lean(),
    Batch.find({ active: { $ne: false }, status: { $in: ["PLANNED", "ACTIVE"] } })
      .select("code batchCode name courseCode courseName capacity facultyName schedule series")
      .sort({ code: 1 })
      .lean(),
  ]);

  const batchCounts = await countBatchStudentsForMany(batches as unknown as BatchLike[]);
  const batchOptions = batches.map((b) => {
    const assignedCount = batchCounts.get(String(b._id)) ?? 0;
    const capacity = Number(b.capacity || 0);
    return {
      id: String(b._id),
      label: formatBatchOptionLabel({
        ...b,
        assignedCount,
        remaining: capacity > 0 ? Math.max(0, capacity - assignedCount) : null,
      }),
    };
  });

  const studentIds = [...new Set(logs.map((l) => String(l.studentId)))];
  const students = await Student.find({ _id: { $in: studentIds } })
    .select("_id fullName studentName stCode studentNumber regnNo primaryPhone mobileNumber courseCode courseName status")
    .lean();
  const studentMap = new Map(students.map((s) => [String(s._id), s]));

  return <section className="page-stack">
    <div className="erp-card">
      <div className="erp-card-head">
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>Student Lifecycle</p>
          <h2 style={{ margin: "4px 0" }}>Dropouts & Rejoining</h2>
          <p style={{ margin: 0 }}>Dropout/rejoin history. Rejoining moves student back to same or another batch; student/fee records remain intact.</p>
        </div>
      </div>
      <div className="student-table-wrap"><table className="student-table">
        <thead><tr><th>When</th><th>Student</th><th>Mobile</th><th>Action</th><th>From</th><th>To</th><th>Remark</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{logs.map((l) => {
          const s = studentMap.get(String(l.studentId));
          const mobile = String((s as Record<string, unknown> | undefined)?.primaryPhone || (s as Record<string, unknown> | undefined)?.mobileNumber || "");
          const stCode = String((s as Record<string, unknown> | undefined)?.stCode || (s as Record<string, unknown> | undefined)?.studentNumber || (s as Record<string, unknown> | undefined)?.regnNo || String(l.studentId));
          const name = String((s as Record<string, unknown> | undefined)?.fullName || (s as Record<string, unknown> | undefined)?.studentName || "Unknown");
          const status = String((s as Record<string, unknown> | undefined)?.status || "");
          return <tr key={String(l._id)}>
            <td className="tabular-nums">{l.createdAt ? new Date(l.createdAt).toLocaleString("en-IN") : "—"}</td>
            <td><b>{name}</b><div className="muted" style={{ fontSize: 12 }}>{stCode}</div></td>
            <td className="tabular-nums">{mobile ? <a href={`tel:${mobile}`}>{mobile}</a> : "—"}</td>
            <td><b>{String(l.action).replace("_", " ")}</b></td>
            <td>{String(l.fromBatchCode || l.fromBatchName || "—")}</td>
            <td>{String(l.toBatchCode || l.toBatchName || "—")}</td>
            <td>{String(l.remark || "—")}</td>
            <td><span className={`status-pill ${status === "DROPPED_OUT" ? "bad" : "ok"}`}>{status || "—"}</span></td>
            <td>
              <div className="id-row-action">
                <Link className="table-link" href={`/dashboard/students/${encodeURIComponent(stCode)}`}>Profile</Link>
                {status === "DROPPED_OUT" && <DropoutActions studentId={String(l.studentId)} studentName={name} fromBatchId={l.fromBatchId ? String(l.fromBatchId) : ""} batches={batchOptions} />}
              </div>
            </td>
          </tr>;
        })}</tbody>
      </table></div>
      {!logs.length && <p className="empty-copy">No dropout/rejoin records yet. Mark a student as dropout from the batch workspace (⋮ menu).</p>}
    </div>
  </section>;
}
