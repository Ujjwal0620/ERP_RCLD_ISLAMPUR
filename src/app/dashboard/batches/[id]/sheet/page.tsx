import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import Enrollment from "@/models/Enrollment";
import { buildBatchRosterFees } from "@/lib/fees/batch-student-fee";
import { formatINR, formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string; days?: string }> };

function addDays(date: Date, days: number) { const d = new Date(date); d.setDate(d.getDate() + days); return d; }
function ymd(d: Date) { return d.toISOString().slice(0, 10); }

export default async function Page({ params, searchParams }: Params) {
  await requirePermission("courses.manage");
  const { id } = await params;
  const sp = await searchParams;
  const start = sp.date ? new Date(sp.date) : new Date();
  const safeStart = Number.isNaN(start.getTime()) ? new Date() : start;
  const days = Math.min(10, Math.max(1, Number(sp.days || 5) || 5));
  const dates = Array.from({ length: days }, (_, i) => addDays(safeStart, i));

  await connectToDatabase();
  const batch = await Batch.findById(id).lean();
  if (!batch) return <div className="notice-panel"><b>Batch not found</b></div>;

  const names = [String(batch.name || "").trim(), String(batch.code || "").trim()].filter(Boolean);
  const enrollmentStudentIds = await Enrollment.find({ $or: [{ batchId: batch._id }, { batchNameSnapshot: { $in: names } }] }).select("studentId").lean().catch(() => []);
  const students = await Student.find({ $or: [{ batch: { $in: names } }, { batchCode: { $in: names } }, { batchCodes: { $in: names } }, { batchIds: batch._id }, { _id: { $in: enrollmentStudentIds.map((e) => e.studentId) } }] })
    .select("_id fullName studentName stCode studentNumber enrollmentNo regnNo primaryPhone mobileNumber studentMobile courseCode courseName course currentCourse admissionDate dateOfAdmission totalFee fee totalFeesPaid dueAmount status")
    .sort({ fullName: 1, studentName: 1 }).limit(500).lean();

  const feeMap = await buildBatchRosterFees(students as unknown as Record<string, unknown>[], safeStart);

  return <div className="erp-card" style={{ padding: 16 }}>
    <style>{`@media print { .no-print{display:none!important} .erp-card{box-shadow:none!important;border:0!important;padding:0!important} body{background:#fff!important} .print-sheet{font-size:11px} .print-sheet th,.print-sheet td{padding:4px 6px!important} }`}</style>
    <div className="no-print" style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}>
      <div>
        <h2 style={{ margin: 0 }}>Batch Sheet — {String(batch.code || "")} {String(batch.name || "")}</h2>
        <p style={{ margin: "4px 0 0" }}>{String(batch.courseCode || "")} {String(batch.courseName || "")} · Faculty: {String(batch.facultyName || "—")} · {students.length} students</p>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <a className="secondary-action" href={`/dashboard/batches/${id}`}>Back</a>
        <a className="primary-action" href="javascript:window.print()">Print / Save PDF</a>
      </div>
    </div>

    <div style={{ marginBottom: 10, fontSize: 12 }}>
      <b>Period:</b> {formatDate(safeStart)} to {formatDate(addDays(safeStart, days - 1))} ({days} days) &nbsp; | &nbsp; <b>Room:</b> {String(batch.room || "—")}
    </div>

    <div className="student-table-wrap">
      <table className="student-table print-sheet" style={{ minWidth: 1200 }}>
        <thead>
          <tr>
            <th>#</th><th>Student</th><th>Mobile</th><th>Course</th><th>Total</th><th>Paid</th><th>Due</th><th>Monthly</th><th>Prev Due</th><th>Current Due</th><th>Total Due Now</th>
            {dates.map((d) => <th key={ymd(d)} style={{ textAlign: "center" }}>{d.toLocaleDateString("en-IN", { weekday: "short" })}<div style={{ fontSize: 10, fontWeight: 400 }}>{d.toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit" })}</div></th>)}
            <th>Remark</th>
          </tr>
        </thead>
        <tbody>
          {(students as unknown as Record<string, unknown>[]).map((s, i) => {
            const fee = feeMap.get(String(s._id)) || { totalFee: 0, paid: 0, due: 0, monthlyInstallment: 0, monthlyDueTotal: 0, monthlyDuePrevious: 0, monthlyDueCurrent: 0 };
            const name = String(s.fullName || s.studentName || "");
            const stCode = String(s.stCode || s.studentNumber || s.enrollmentNo || s.regnNo || "");
            const mobile = String(s.primaryPhone || s.mobileNumber || s.studentMobile || "");
            return <tr key={String(s._id)}>
              <td className="tabular-nums">{i + 1}</td>
              <td><b>{name}</b><div style={{ fontSize: 10, color: "#64748b" }}>{stCode}</div></td>
              <td className="tabular-nums">{mobile ? <a href={`tel:${mobile}`} style={{ color: "#1d4ed8", textDecoration: "none" }}>{mobile}</a> : "—"}</td>
              <td>{String(s.courseCode || s.courseName || s.course || "")}</td>
              <td className="tabular-nums">{formatINR(fee.totalFee)}</td>
              <td className="tabular-nums">{formatINR(fee.paid)}</td>
              <td className="tabular-nums" style={{ fontWeight: 700 }}>{formatINR(fee.due)}</td>
              <td className="tabular-nums">{fee.monthlyInstallment ? formatINR(fee.monthlyInstallment) : "—"}</td>
              <td className="tabular-nums" style={{ color: fee.monthlyDuePrevious > 0 ? "#b91c1c" : undefined }}>{formatINR(fee.monthlyDuePrevious || 0)}</td>
              <td className="tabular-nums" style={{ color: fee.monthlyDueCurrent > 0 ? "#b45309" : undefined }}>{formatINR(fee.monthlyDueCurrent || 0)}</td>
              <td className="tabular-nums" style={{ fontWeight: 700, color: fee.monthlyDueTotal > 0 ? "#b91c1c" : "#166534" }}>{formatINR(fee.monthlyDueTotal)}</td>
              {dates.map((d) => <td key={ymd(d)} style={{ minWidth: 42, height: 28, border: "1px solid #94a3b8" }}></td>)}
              <td style={{ minWidth: 120 }}></td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    {!students.length && <p className="empty-copy">No students assigned to this batch.</p>}
    <p className="no-print muted" style={{ marginTop: 10, fontSize: 12 }}>Tip: use query `?date=YYYY-MM-DD&days=5` for a specific 5-day period. This sheet is read-only; it does not modify student/fee data.</p>
  </div>;
}
