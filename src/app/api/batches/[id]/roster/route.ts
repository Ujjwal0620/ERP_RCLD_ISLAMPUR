import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import Enrollment from "@/models/Enrollment";
import { buildBatchRosterFees } from "@/lib/fees/batch-student-fee";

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

    const names = [String(batch.name || "").trim(), String(batch.code || "").trim()].filter(Boolean);
    const enrollmentStudentIds = await Enrollment.find({ $or: [{ batchId: batch._id }, { batchNameSnapshot: { $in: names } }] }).select("studentId").lean().catch(() => []);
    const studentFilter = {
      $or: [
        { batch: { $in: names } },
        { batchCode: { $in: names } },
        { batchCodes: { $in: names } },
        { batchIds: batch._id },
        { _id: { $in: enrollmentStudentIds.map((e) => e.studentId) } },
      ],
    };
    const students = await Student.find(studentFilter)
      .select("_id fullName studentName stCode studentNumber enrollmentNo regnNo studentCode registrationNoHo formNo courseCode courseName course currentCourse primaryPhone mobileNumber studentMobile admissionDate dateOfAdmission totalFee fee totalFeesPaid dueAmount status batch")
      .sort({ fullName: 1, studentName: 1 }).limit(500).lean();

    const feeMap = await buildBatchRosterFees(students as unknown as Record<string, unknown>[], safeAsOf);

    const rows = (students as unknown as Record<string, unknown>[]).map((s, index) => {
      const sid = String(s._id);
      const fee = feeMap.get(sid) || { totalFee: 0, paid: 0, due: 0, monthlyInstallment: 0, monthlyDuePrevious: 0, monthlyDueCurrent: 0, monthlyDueTotal: 0, feeStatus: "Not Paid" };
      const stCode = String(s.stCode || s.studentNumber || s.enrollmentNo || s.regnNo || "");
      return {
        index: index + 1,
        id: sid,
        name: String(s.fullName || s.studentName || ""),
        stCode,
        formNo: String(s.formNo || ""),
        mobile: String(s.primaryPhone || s.mobileNumber || s.studentMobile || ""),
        course: String(s.courseCode || s.courseName || s.course || s.currentCourse || ""),
        admissionDate: s.admissionDate || s.dateOfAdmission || null,
        status: String(s.status || ""),
        fee,
      };
    });

    const totals = rows.reduce((acc, r) => {
      acc.totalFee += r.fee.totalFee;
      acc.paid += r.fee.paid;
      acc.due += r.fee.due;
      acc.monthlyDue += r.fee.monthlyDueTotal;
      return acc;
    }, { totalFee: 0, paid: 0, due: 0, monthlyDue: 0 });

    return NextResponse.json({
      batch: { id: String(batch._id), code: batch.code, name: batch.name, courseCode: batch.courseCode || "", courseName: batch.courseName || "", capacity: Number(batch.capacity || 0), status: batch.status },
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
