import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { formatINR, formatNumber } from "@/lib/format";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";
import { firstStCode } from "@/lib/import/canonical";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requirePermission("students.read");
    await connectToDatabase();

    const VISIBLE_STUDENT = { status: { $ne: "ARCHIVED" }, archived: { $ne: true } };
    const [totalStudents, totalCollected, recent, courses, noFees, incomplete] = await Promise.all([
      Student.countDocuments(VISIBLE_STUDENT),
      FeePayment.aggregate<{ total: number }>([
        { $group: { _id: null, total: { $sum: "$amountPaid" } } }
      ]),
      Student.find(VISIBLE_STUDENT)
        .sort({ admissionDate: -1, dateOfAdmission: -1, createdAt: -1 })
        .limit(200)
        .select("_id stCode normalizedStCode studentNumber regnNo cleanName fullName course admissionDate dateOfAdmission createdAt totalFee totalFeesPaid totalPaid dueAmount feeStatus feePaymentsCount")
        .lean(),
      Student.distinct("course", { ...VISIBLE_STUDENT, course: { $ne: "" } }),
      Student.countDocuments({ ...VISIBLE_STUDENT, $or: [{ feePaymentsCount: 0 }, { feePaymentsCount: { $exists: false } }] }),
      Student.countDocuments({ ...VISIBLE_STUDENT, isProfileComplete: false })
    ]);

    const recentAdmissions = recent.map((student) => {
      const totalFee = Number(student.totalFee ?? 0);
      const paid = Number(student.totalFeesPaid ?? student.totalPaid ?? 0);
      const due = Number(student.dueAmount ?? Math.max(0, totalFee - paid));
      const status = String(student.feeStatus ?? "");
      const normalizedStatus = /paid/i.test(status) && !/not|un/i.test(status)
        ? "Paid"
        : /partial/i.test(status)
          ? "Partial"
          : due <= 0 && totalFee > 0
            ? "Paid"
            : paid > 0
              ? "Partial"
              : "Due";
      return {
        id: String(student._id),
        stCode: firstStCode(
          student.stCode,
          student.normalizedStCode,
          student.studentNumber,
          student.regnNo,
        ),
        name: String(student.cleanName || student.fullName || "Name not recorded"),
        course: String(student.course ?? ""),
        admissionDate: student.admissionDate ?? student.dateOfAdmission ?? student.createdAt ?? null,
        totalFee,
        paid,
        due,
        feeStatus: normalizedStatus
      };
    });

    const collected = Number(totalCollected[0]?.total ?? 0);
    return NextResponse.json({
      ok: true,
      kpis: {
        totalStudents,
        totalCollected,
        totalCollectedLabel: formatINR(collected),
        courses: courses.length,
        noFees,
        incomplete,
        totalStudentsLabel: formatNumber(totalStudents)
      },
      recentAdmissions
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "DASHBOARD_LOAD_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
