import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import StudentMovementLog from "@/models/StudentMovementLog";
import { batchMembershipFilter } from "@/lib/academics/student-batches";
import { displayStudentCode } from "@/lib/academics/student-code";
import { batchOptionFacultyDisplay, batchOptionSeries, batchOptionTimingSummary } from "@/lib/academics/batch-option";
import { buildBatchRosterFees } from "@/lib/fees/batch-student-fee";
import { formatINR } from "@/lib/format";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const BLANK_DATE = "Date: ____________________";
const ATTENDANCE_COLUMNS = [0, 1, 2, 3, 4];

export default async function Page({ params }: Params) {
  await requirePermission("courses.manage");
  const { id } = await params;

  await connectToDatabase();
  const batch = await Batch.findById(id).lean();
  if (!batch) return <div className="notice-panel"><b>Batch not found</b></div>;

  const students = await Student.find(batchMembershipFilter(batch))
    .select("_id fullName studentName normalizedStCode stCode studentNumber enrollmentNo regnNo studentCode formNo primaryPhone mobileNumber studentMobile courseCode courseName course currentCourse admissionDate dateOfAdmission totalFee fee totalFeesPaid dueAmount status")
    .sort({ fullName: 1, studentName: 1 }).limit(500).lean();

  const rows = students as unknown as Record<string, unknown>[];
  const studentIds = rows.map((student) => student._id);
  const [feeMap, movementLogs] = await Promise.all([
    buildBatchRosterFees(rows, new Date()),
    studentIds.length
      ? StudentMovementLog.find({ studentId: { $in: studentIds } }).sort({ createdAt: -1 }).lean().catch(() => [])
      : Promise.resolve([]),
  ]);

  const movementByStudent = new Map<string, Record<string, unknown>>();
  for (const log of movementLogs as unknown as Record<string, unknown>[]) {
    const sid = String(log.studentId);
    if (!movementByStudent.has(sid)) movementByStudent.set(sid, log);
  }

  const totals = rows.reduce<{ totalFees: number; monthlyFeesDue: number; previousDue: number; dueTillNow: number; totalDueFees: number }>((acc, student) => {
    const fee = feeMap.get(String(student._id));
    if (!fee) return acc;
    acc.totalFees += fee.totalFees;
    acc.monthlyFeesDue += fee.monthlyFeesDue;
    acc.previousDue += fee.previousDue;
    acc.dueTillNow += fee.dueTillNow;
    acc.totalDueFees += fee.totalDueFees;
    return acc;
  }, { totalFees: 0, monthlyFeesDue: 0, previousDue: 0, dueTillNow: 0, totalDueFees: 0 });

  const series = batchOptionSeries(batch as never);
  const courseDisplay = (() => {
    const code = String(batch.courseCode || "").trim();
    const name = String(batch.courseName || "").trim();
    if (!code) return name || "—";
    if (!name || name.toLowerCase() === code.toLowerCase()) return code;
    return `${code} · ${name}`;
  })();

  return <div className="erp-card" style={{ padding: 16 }}>
    <style>{`
      @page { size: A4 landscape; margin: 8mm; }
      @media print {
        .no-print { display: none !important; }
        .erp-card { box-shadow: none !important; border: 0 !important; padding: 0 !important; }
        body { background: #fff !important; }
        .print-sheet { font-size: 9px; }
        .print-sheet th, .print-sheet td { padding: 4px 4px !important; border: 1px solid #1e293b !important; }
        .print-sheet thead { display: table-header-group; }
        .print-sheet tr { break-inside: avoid; page-break-inside: avoid; }
        .print-sheet .attendance-cell { height: 28px; }
        .print-sheet { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }
    `}</style>

    <div className="no-print" style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}>
      <div>
        <h2 style={{ margin: 0 }}>Batch Sheet — {String(batch.code || "")} {String(batch.name || "")}</h2>
        <p style={{ margin: "4px 0 0" }}>{courseDisplay} · Faculty: {batchOptionFacultyDisplay(batch as never)} · {rows.length} students</p>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <a className="secondary-action" href={`/dashboard/batches/${id}`}>Back to Batch</a>
      </div>
    </div>

    <div className="print-sheet" style={{ border: "1.4px solid #1e293b", borderRadius: 6, padding: "8px 10px", marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: 0.4 }}>RCLD ISLAMPUR</div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: "#334155", textTransform: "uppercase" }}>Batch Attendance &amp; Fee Register</div>
        </div>
        <div style={{ textAlign: "right", fontSize: 11, fontWeight: 700 }}>
          {String(batch.code || "Batch")}
          <div style={{ fontWeight: 400, color: "#334155" }}>{String(batch.name || "")}</div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", border: "1px solid #94a3b8", marginTop: 8 }}>
        {[
          ["Batch Code", String(batch.code || "—")],
          ["Batch Name", String(batch.name || "—")],
          ["Course", courseDisplay],
          ["Series & Timing", `${series.join(", ") || "—"} · ${batchOptionTimingSummary(batch as never)}`],
          ["Assigned Faculty", batchOptionFacultyDisplay(batch as never)],
          ["Total Students", `${rows.length} / ${Number(batch.capacity || 0) > 0 ? Number(batch.capacity) : "No limit"}`],
          ["Room", String(batch.room || "—")],
          ["Date", BLANK_DATE],
        ].map(([label, value]) => <div key={label} style={{ borderRight: "1px solid #94a3b8", borderBottom: "1px solid #94a3b8", padding: "5px 7px", minHeight: 34 }}>
          <div style={{ fontSize: 8, textTransform: "uppercase", letterSpacing: 0.5, color: "#475569", marginBottom: 2 }}>{label}</div>
          <div style={{ fontSize: 10.5, fontWeight: 600 }}>{value}</div>
        </div>)}
      </div>
    </div>

    <div className="student-table-wrap">
      <table className="student-table print-sheet" style={{ minWidth: 1120, borderCollapse: "collapse", tableLayout: "fixed" }}>
        <thead>
          <tr>
            <th style={{ width: 26, textAlign: "center" }}>#</th>
            <th style={{ width: 96 }}>Student Code / Reg No.</th>
            <th style={{ width: 170 }}>Student Name</th>
            <th style={{ width: 86, textAlign: "center" }}>Mobile No.</th>
            {ATTENDANCE_COLUMNS.map((index) => <th key={index} style={{ width: 62, textAlign: "center", fontSize: 8, lineHeight: 1.4, height: 34 }}>Date: ______<div style={{ fontWeight: 400 }}>(P / A / L)</div></th>)}
            <th style={{ width: 78, textAlign: "right" }}>Total Fees</th>
            <th style={{ width: 78, textAlign: "right" }}>Monthly Due</th>
            <th style={{ width: 82, textAlign: "right" }}>Previous Due</th>
            <th style={{ width: 86, textAlign: "right" }}>Due Till Now</th>
            <th style={{ width: 80, textAlign: "right" }}>Total Due</th>
            <th style={{ width: 96 }}>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((student, index) => {
            const fee = feeMap.get(String(student._id));
            const name = String(student.fullName || student.studentName || "");
            const latest = movementByStudent.get(String(student._id));
            const action = String(latest?.action || "");
            const tag = action === "TRANSFERRED"
              ? `Shifted: ${String(latest?.fromBatchCode || "—")} → ${String(latest?.toBatchCode || "—")}`
              : action === "REJOINED"
                ? `Rejoined → ${String(latest?.toBatchCode || "—")}`
                : "";
            return <tr key={String(student._id)}>
              <td style={{ textAlign: "center" }}>{index + 1}</td>
              <td style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontWeight: 700 }}>{displayStudentCode(student)}</td>
              <td>
                <b>{name}</b>
                {tag && <div style={{ fontSize: 8, fontWeight: 700, color: "#3730a3", marginTop: 2 }}>{tag}</div>}
              </td>
              <td style={{ textAlign: "center" }}>{String(student.primaryPhone || student.mobileNumber || student.studentMobile || "")}</td>
              {ATTENDANCE_COLUMNS.map((day) => <td key={day} className="attendance-cell" style={{ height: 28, border: "1px solid #94a3b8" }}></td>)}
              <td style={{ textAlign: "right" }}>{formatINR(fee?.totalFees ?? 0)}</td>
              <td style={{ textAlign: "right" }}>{formatINR(fee?.monthlyFeesDue ?? 0)}</td>
              <td style={{ textAlign: "right" }}>{formatINR(fee?.previousDue ?? 0)}</td>
              <td style={{ textAlign: "right", fontWeight: (fee?.dueTillNow ?? 0) > 0 ? 700 : 400, color: (fee?.dueTillNow ?? 0) > 0 ? "#b91c1c" : undefined }}>{formatINR(fee?.dueTillNow ?? 0)}</td>
              <td style={{ textAlign: "right", fontWeight: (fee?.totalDueFees ?? 0) > 0 ? 700 : 400, color: (fee?.totalDueFees ?? 0) > 0 ? "#b91c1c" : undefined }}>{formatINR(fee?.totalDueFees ?? 0)}</td>
              <td></td>
            </tr>;
          })}
          <tr>
            <td colSpan={4} style={{ textAlign: "right", fontWeight: 800, background: "#f1f5f9" }}>Totals ({rows.length} students)</td>
            {ATTENDANCE_COLUMNS.map((day) => <td key={day} style={{ background: "#f1f5f9" }}></td>)}
            <td style={{ textAlign: "right", fontWeight: 800, background: "#f1f5f9" }}>{formatINR(totals.totalFees)}</td>
            <td style={{ textAlign: "right", fontWeight: 800, background: "#f1f5f9" }}>{formatINR(totals.monthlyFeesDue)}</td>
            <td style={{ textAlign: "right", fontWeight: 800, background: "#f1f5f9" }}>{formatINR(totals.previousDue)}</td>
            <td style={{ textAlign: "right", fontWeight: 800, background: "#f1f5f9", color: totals.dueTillNow > 0 ? "#b91c1c" : undefined }}>{formatINR(totals.dueTillNow)}</td>
            <td style={{ textAlign: "right", fontWeight: 800, background: "#f1f5f9", color: totals.totalDueFees > 0 ? "#b91c1c" : undefined }}>{formatINR(totals.totalDueFees)}</td>
            <td style={{ background: "#f1f5f9" }}></td>
          </tr>
        </tbody>
      </table>
    </div>
    {!rows.length && <p className="empty-copy">No students assigned to this batch.</p>}

    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 18, marginTop: 14, fontSize: 9.5 }}>
      <div>Mark <b>P</b> = Present · <b>A</b> = Absent · <b>L</b> = Leave</div>
      <div style={{ minWidth: 200, textAlign: "center" }}><div style={{ borderTop: "1px solid #334155", height: 22, marginBottom: 4 }}></div>Faculty Signature</div>
      <div style={{ minWidth: 200, textAlign: "center" }}><div style={{ borderTop: "1px solid #334155", height: 22, marginBottom: 4 }}></div>Office / Centre Head</div>
      <div style={{ minWidth: 200, textAlign: "center" }}><div style={{ borderTop: "1px solid #334155", height: 22, marginBottom: 4 }}></div>{BLANK_DATE}</div>
    </div>
  </div>;
}
