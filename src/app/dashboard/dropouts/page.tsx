import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Student from "@/models/Student";
import Batch from "@/models/Batch";
import StudentContactLog from "@/models/StudentContactLog";
import StudentMovementLog from "@/models/StudentMovementLog";
import DropoutRegister, { type DropoutRow } from "@/components/students/DropoutRegister";
import { formatBatchOptionLabel } from "@/lib/academics/batch-option";
import { type BatchLike, countBatchStudentsForMany } from "@/lib/academics/student-batches";
import { startOfIstMonth } from "@/lib/ist-date";

export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export default async function Page() {
  await requirePermission("courses.manage");
  await connectToDatabase();

  const monthStart = startOfIstMonth(new Date()) ?? new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  const [droppedStudents, batches, rejoinedThisMonth] = await Promise.all([
    Student.find({ status: "DROPPED_OUT", archived: { $ne: true } })
      .select("_id fullName studentName stCode studentNumber regnNo formNo primaryPhone mobileNumber studentMobile courseCode courseName course currentCourse batch batchCode status")
      .sort({ updatedAt: -1 })
      .limit(500)
      .lean(),
    Batch.find({ active: { $ne: false }, status: { $in: ["PLANNED", "ACTIVE"] } })
      .select("code batchCode name courseCode courseName capacity facultyName schedule series status")
      .sort({ code: 1 })
      .lean(),
    StudentMovementLog.countDocuments({ action: "REJOINED", createdAt: { $gte: monthStart } }).catch(() => 0),
  ]);

  const studentIds = (droppedStudents as unknown as Record<string, unknown>[]).map((student) => student._id);

  const [dropLogs, contactLogs] = await Promise.all([
    studentIds.length
      ? StudentMovementLog.find({ studentId: { $in: studentIds }, action: "DROPPED_OUT" })
          .sort({ createdAt: -1 })
          .lean()
          .catch(() => [])
      : Promise.resolve([]),
    studentIds.length
      ? StudentContactLog.aggregate([
          { $match: { studentId: { $in: studentIds } } },
          { $sort: { createdAt: -1 } },
          {
            $group: {
              _id: "$studentId",
              count: { $sum: 1 },
              lastCallAt: { $first: "$createdAt" },
              lastCallingRemark: { $first: { $ifNull: ["$callingRemark", "$remark"] } },
            },
          },
        ]).catch(() => [])
      : Promise.resolve([]),
  ]);

  const dropByStudent = new Map<string, Record<string, unknown>>();
  for (const log of dropLogs as unknown as Record<string, unknown>[]) {
    const sid = String(log.studentId);
    if (!dropByStudent.has(sid)) dropByStudent.set(sid, log);
  }
  const contactByStudent = new Map<string, { count: number; lastCallAt: Date | null; lastCallingRemark: string }>();
  for (const row of contactLogs as Array<{ _id: unknown; count?: number; lastCallAt?: Date; lastCallingRemark?: string }>) {
    contactByStudent.set(String(row._id), {
      count: Number(row.count || 0),
      lastCallAt: row.lastCallAt ? new Date(row.lastCallAt) : null,
      lastCallingRemark: String(row.lastCallingRemark || ""),
    });
  }

  const batchCounts = await countBatchStudentsForMany(batches as unknown as BatchLike[]);
  const batchOptions = (batches as unknown as Record<string, unknown>[]).map((batch) => {
    const assignedCount = batchCounts.get(String(batch._id)) ?? 0;
    const capacity = Number(batch.capacity || 0);
    return {
      id: String(batch._id),
      label: formatBatchOptionLabel({
        ...batch,
        assignedCount,
        remaining: capacity > 0 ? Math.max(0, capacity - assignedCount) : null,
      }),
    };
  });

  const rows: DropoutRow[] = (droppedStudents as unknown as Record<string, unknown>[]).map((student) => {
    const sid = String(student._id);
    const log = dropByStudent.get(sid);
    const snapshot = log && typeof log.attendanceSnapshot === "object" && log.attendanceSnapshot
      ? (log.attendanceSnapshot as Record<string, unknown>)
      : null;
    const from = snapshot && typeof snapshot.from === "object" && snapshot.from
      ? (snapshot.from as Record<string, unknown>)
      : null;
    const contact = contactByStudent.get(sid);
    return {
      id: sid,
      name: String(student.fullName || student.studentName || "Unknown"),
      stCode: String(student.stCode || student.studentNumber || student.regnNo || student.formNo || ""),
      mobile: String(student.primaryPhone || student.mobileNumber || student.studentMobile || ""),
      course: String(student.courseCode || student.courseName || student.course || student.currentCourse || ""),
      previousBatchId: String(log?.fromBatchId || ""),
      previousBatchCode: String(log?.fromBatchCode || student.batchCode || student.batch || ""),
      previousBatchName: String(log?.fromBatchName || ""),
      previousFaculty: String(log?.fromFaculty || ""),
      dropoutRemark: String(log?.remark || ""),
      droppedOn: log?.createdAt ? new Date(String(log.createdAt)).toISOString() : null,
      attendanceTotal: Number(from?.total || 0),
      attendancePresent: Number(from?.present || 0),
      attendancePercentage: Number(from?.percentage || 0),
      lastCallAt: contact?.lastCallAt ? contact.lastCallAt.toISOString() : null,
      lastCallingRemark: contact?.lastCallingRemark || "",
      callCount: contact?.count || 0,
    };
  });

  const contacted = rows.filter((row) => row.callCount > 0).length;
  const totalCalls = rows.reduce((sum, row) => sum + row.callCount, 0);

  return <section className="page-stack">
    <div className="kpi-strip kpi-strip-5">
      <div><span>Total Dropouts</span><strong className="tabular-nums">{rows.length}</strong><small>Awaiting follow-up / rejoin</small></div>
      <div><span>Rejoined This Month</span><strong className="tabular-nums">{rejoinedThisMonth}</strong><small>Dropped back to a batch</small></div>
      <div><span>Contacted Students</span><strong className="tabular-nums">{contacted}</strong><small>{totalCalls} call remark{totalCalls === 1 ? "" : "s"} logged</small></div>
    </div>
    <DropoutRegister rows={rows} batches={batchOptions} />
  </section>;
}
