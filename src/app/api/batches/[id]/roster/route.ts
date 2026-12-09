import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { batchMembershipFilter } from "@/lib/academics/student-batches";
import { resolveStudentCode } from "@/lib/academics/student-code";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import StudentMovementLog from "@/models/StudentMovementLog";
import { buildBatchRosterFees } from "@/lib/fees/batch-student-fee";
import {
  batchOptionFacultyDisplay,
  batchOptionSchedule,
  batchOptionSeries,
  batchOptionTimingSummary,
} from "@/lib/academics/batch-option";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    await requirePermission("courses.manage");
    const { id } = await params;
    const url = new URL(request.url);
    const asOf = url.searchParams.get("date");
    const asOfDate = asOf ? new Date(asOf) : new Date();
    const safeAsOf = Number.isNaN(asOfDate.getTime()) ? new Date() : asOfDate;

    await connectToDatabase();
    const batch = await Batch.findById(id).lean();
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

    // Exact single-batch membership only. Enrollment snapshots are historical
    // and must not re-add a student who has since been shifted to another batch.
    const students = await Student.find(batchMembershipFilter(batch))
      .select("_id fullName studentName normalizedStCode stCode studentNumber enrollmentNo regnNo studentCode registrationNoHo formNo courseCode courseName course currentCourse primaryPhone mobileNumber studentMobile admissionDate dateOfAdmission totalFee fee totalFeesPaid dueAmount status batch")
      .sort({ fullName: 1, studentName: 1 }).limit(500).lean();

    const studentIds = (students as unknown as Record<string, unknown>[]).map((s) => s._id);
    const feeMapPromise = buildBatchRosterFees(students as unknown as Record<string, unknown>[], safeAsOf);
    // One movement query for the whole roster (no N+1). Logs are read-only.
    const movementLogsPromise = studentIds.length
      ? StudentMovementLog.find({ studentId: { $in: studentIds } })
          .sort({ createdAt: -1 })
          .lean()
          .catch(() => [])
      : Promise.resolve([]);
    const [feeMap, movementLogs] = await Promise.all([feeMapPromise, movementLogsPromise]);

    const movementByStudent = new Map<string, { latest: Record<string, unknown> | null; count: number }>();
    for (const log of movementLogs as unknown as Record<string, unknown>[]) {
      const sid = String(log.studentId);
      const entry = movementByStudent.get(sid) ?? { latest: null, count: 0 };
      entry.count += 1;
      if (!entry.latest) entry.latest = log;
      movementByStudent.set(sid, entry);
    }

    const rows = (students as unknown as Record<string, unknown>[]).map((s, index) => {
      const sid = String(s._id);
      const fee = feeMap.get(sid) || {
        totalFees: 0, totalPaid: 0, totalDueFees: 0, monthlyInstallment: 0,
        monthlyFeesDue: 0, previousDue: 0, dueTillNow: 0,
        totalFee: 0, paid: 0, due: 0, monthlyDuePrevious: 0, monthlyDueCurrent: 0, monthlyDueTotal: 0,
        feeStatus: "Not Paid",
      };
      // Fixed priority so the sheet always matches the institute's fee register.
      const stCode = resolveStudentCode(s as never);
      const movement = movementByStudent.get(sid);
      const latest = movement?.latest ?? null;
      const toBatch = latest && typeof latest.toBatch === "object" && latest.toBatch
        ? (latest.toBatch as Record<string, unknown>)
        : {};
      const fromBatch = latest && typeof latest.fromBatch === "object" && latest.fromBatch
        ? (latest.fromBatch as Record<string, unknown>)
        : {};
      // Older rows store the codes on the log itself instead of nested snapshots.
      const toBatchCode = String(toBatch.batchCode || latest?.toBatchCode || "");
      const fromBatchCode = String(fromBatch.batchCode || latest?.fromBatchCode || "");
      const toBatchId = String(toBatch.batchId || latest?.toBatchId || "");
      const action = String(latest?.action || "");
      return {
        index: index + 1,
        id: sid,
        name: String(s.fullName || s.studentName || ""),
        studentCode: stCode || "—",
        stCode,
        regnNo: String(s.regnNo || ""),
        enrollmentNo: String(s.enrollmentNo || ""),
        formNo: String(s.formNo || ""),
        mobile: String(s.primaryPhone || s.mobileNumber || s.studentMobile || ""),
        course: String(s.courseCode || s.courseName || s.course || s.currentCourse || ""),
        admissionDate: s.admissionDate || s.dateOfAdmission || null,
        status: String(s.status || ""),
        fee,
        movementCount: movement?.count ?? 0,
        latestMovement: latest
          ? {
              action,
              remark: String(latest.remark || ""),
              occurredAt: latest.createdAt || latest.effectiveDate || null,
              actor: String(latest.createdByName || ""),
              actorRole: String(latest.createdByRole || ""),
              fromBatchCode,
              toBatchCode,
              fromBatchName: String(fromBatch.name || latest.fromBatchName || ""),
              toBatchName: String(toBatch.name || latest.toBatchName || ""),
              fromFaculty: String(latest.fromFaculty || fromBatch.facultyDisplay || ""),
              toFaculty: String(latest.toFaculty || toBatch.facultyDisplay || ""),
              fromSeries: Array.isArray(latest.fromSeries) ? latest.fromSeries : fromBatch.series || [],
              toSeries: Array.isArray(latest.toSeries) ? latest.toSeries : toBatch.series || [],
              attendanceSnapshot: latest.attendanceSnapshot ?? null,
            }
          : null,
        shiftedIntoThisBatch: action === "TRANSFERRED" && toBatchId === String(batch._id),
        rejoinedIntoThisBatch: action === "REJOINED" && toBatchId === String(batch._id),
      };
    });

    const totals = rows.reduce((acc, r) => {
      acc.totalFee += r.fee.totalFee;
      acc.paid += r.fee.paid;
      acc.due += r.fee.due;
      acc.monthlyDue += r.fee.monthlyDueTotal;
      acc.totalFees += r.fee.totalFees;
      acc.totalPaid += r.fee.totalPaid;
      acc.totalDueFees += r.fee.totalDueFees;
      acc.monthlyFeesDue += r.fee.monthlyFeesDue;
      acc.previousDue += r.fee.previousDue;
      acc.dueTillNow += r.fee.dueTillNow;
      return acc;
    }, {
      totalFee: 0, paid: 0, due: 0, monthlyDue: 0,
      totalFees: 0, totalPaid: 0, totalDueFees: 0, monthlyFeesDue: 0, previousDue: 0, dueTillNow: 0,
    });

    return NextResponse.json({
      batch: {
        id: String(batch._id),
        code: batch.code || batch.batchCode || "",
        name: batch.name,
        courseCode: batch.courseCode || "",
        courseName: batch.courseName || "",
        room: String(batch.room || ""),
        capacity: Number(batch.capacity || 0),
        status: batch.status,
        facultyName: String(batch.facultyName || ""),
        facultyDisplay: batchOptionFacultyDisplay(batch as never),
        series: batchOptionSeries(batch as never),
        timingSummary: batchOptionTimingSummary(batch as never),
        schedule: batchOptionSchedule(batch as never),
      },
      asOfDate: safeAsOf.toISOString().slice(0, 10),
      totals,
      students: rows,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/roster]", message);
    return NextResponse.json({ error: "Unable to load batch roster." }, { status: 500 });
  }
}
