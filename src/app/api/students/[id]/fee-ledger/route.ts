import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { buildStudentFeeLedger, resolveOtherHeadKey } from "@/lib/fees/student-fee-ledger";
import { normalizeFeeStCode } from "@/lib/fees/student-fee-summary";
import { resolveCourseFee } from "@/lib/student-import/course-fee-rules";
import Course from "@/models/Course";
import FeeCharge from "@/models/FeeCharge";
import FeePayment from "@/models/FeePayment";
import FeeSettings from "@/models/FeeSettings";
import FeeWaiver from "@/models/FeeWaiver";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function findStudent(id: string) {
  const code = normalizeFeeStCode(id);
  if (mongoose.isValidObjectId(id)) {
    const byId = await Student.findById(id).lean();
    if (byId) return byId;
  }
  if (!code) return null;
  return Student.findOne({
    $or: [{ stCode: code }, { normalizedStCode: code }, { studentNumber: code }],
  }).lean();
}

async function masterTotalForCourse(course: string): Promise<number | null> {
  if (!course) return null;
  const master = await Course.findOne({ code: course.toUpperCase() }).select("totalFeePaise").lean();
  if (!master || master.totalFeePaise == null) return null;
  return Number(master.totalFeePaise) / 100;
}

export async function GET(_request: Request, { params }: Params) {
  try {
    await requirePermission("students.read");
    await connectToDatabase();
    const { id } = await params;
    const student = await findStudent(id);
    if (!student) return NextResponse.json({ ok: false, error: "STUDENT_NOT_FOUND" }, { status: 404 });

    const stCode = normalizeFeeStCode(student.stCode || student.normalizedStCode || student.studentNumber);
    const course = String(student.course || student.courseName || "");
    const [payments, plan, settings, waivers, charges, masterTotal] = await Promise.all([
      FeePayment.find({ $or: [{ normalizedStCode: stCode }, { stCode }, { studentId: student._id }] })
        .sort({ paymentDate: -1 })
        .lean(),
      StudentFee.findOne({ stCode }).lean(),
      FeeSettings.findOne({ key: "default" }).lean(),
      FeeWaiver.find({ studentId: student._id }).lean(),
      FeeCharge.find({ studentId: student._id }).lean(),
      masterTotalForCourse(course),
    ]);

    const rule = resolveCourseFee(course, masterTotal);
    const courseFeeTotal =
      Number(plan?.courseFeeTotal ?? 0) ||
      Number(student.totalFee ?? student.fee ?? 0) ||
      rule.totalFee;
    const ledger = buildStudentFeeLedger({
      courseFeeTotal,
      discount: plan?.discount ?? 0,
      admissionDate: student.admissionDate ?? student.dateOfAdmission ?? null,
      status: student.status ?? "",
      payments: payments as never,
      waivers: waivers.map((waiver) => ({
        monthKey: waiver.monthKey,
        amount: waiver.amount,
        reason: waiver.reason,
      })),
      charges: charges.map((charge) => ({
        head: charge.head,
        amount: charge.amount,
        waived: charge.waived,
        note: charge.note,
      })),
      planAssessed: {
        registrationFee: plan?.registrationFee ?? 0,
        idCard: plan?.idCardFee ?? 0,
      },
      settings,
    });

    return NextResponse.json({
      ok: true,
      stCode,
      student: {
        id: String(student._id),
        name: String(student.cleanName || student.fullName || student.studentName || ""),
        course,
        admissionDate: student.admissionDate ?? student.dateOfAdmission ?? null,
      },
      settings: {
        lateFineAmountPerMonth: settings?.lateFineAmountPerMonth ?? 50,
        lateFineCutoffDay: settings?.lateFineCutoffDay ?? 10,
      },
      waivers: waivers.map((waiver) => ({
        id: String(waiver._id),
        monthKey: waiver.monthKey,
        amount: waiver.amount,
        reason: waiver.reason,
      })),
      charges: charges.map((charge) => ({
        id: String(charge._id),
        head: charge.head,
        amount: charge.amount,
        note: charge.note,
        waived: charge.waived,
        waiverReason: charge.waiverReason,
      })),
      ledger,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "FEE_LEDGER_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("students.update");
    await connectToDatabase();
    const { id } = await params;
    const student = await findStudent(id);
    if (!student) return NextResponse.json({ ok: false, error: "STUDENT_NOT_FOUND" }, { status: 404 });
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const action = String(body.action ?? "");
    const stCode = normalizeFeeStCode(student.stCode || student.normalizedStCode || student.studentNumber);

    if (action === "charge") {
      const head = resolveOtherHeadKey(body.head);
      const amount = Math.max(0, Number(body.amount ?? 0));
      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ ok: false, error: "INVALID_AMOUNT" }, { status: 400 });
      }
      const charge = await FeeCharge.create({
        studentId: student._id,
        stCode,
        head,
        amount: Math.round(amount * 100) / 100,
        note: String(body.note ?? ""),
        createdBy: actor.id,
      });
      return NextResponse.json({ ok: true, charge });
    }

    if (action === "charge-delete") {
      await FeeCharge.deleteOne({ _id: String(body.chargeId ?? ""), studentId: student._id });
      return NextResponse.json({ ok: true });
    }

    if (action === "charge-waive") {
      const waived = body.waived !== false;
      await FeeCharge.updateOne(
        { _id: String(body.chargeId ?? ""), studentId: student._id },
        { $set: { waived, waiverReason: String(body.reason ?? ""), updatedBy: actor.id } },
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "waive") {
      const monthKey = String(body.monthKey ?? "");
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return NextResponse.json({ ok: false, error: "INVALID_MONTH" }, { status: 400 });
      }
      const amount = Math.max(0, Number(body.amount ?? 50));
      const waiver = await FeeWaiver.findOneAndUpdate(
        { studentId: student._id, monthKey },
        {
          $set: {
            stCode,
            amount,
            reason: String(body.reason ?? "Late fine waived by admin"),
            updatedBy: actor.id,
          },
          $setOnInsert: { createdBy: actor.id },
        },
        { new: true, upsert: true },
      );
      return NextResponse.json({ ok: true, waiver });
    }

    if (action === "unwaive") {
      await FeeWaiver.deleteOne({ studentId: student._id, monthKey: String(body.monthKey ?? "") });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "UNKNOWN_ACTION" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "FEE_LEDGER_SAVE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
