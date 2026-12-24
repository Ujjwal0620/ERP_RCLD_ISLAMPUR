import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { writeDeletionBackup } from "@/lib/data-safety";
import { buildStudentFeeLedger, resolveOtherHeadKey } from "@/lib/fees/student-fee-ledger";
import { normalizeFeeStCode } from "@/lib/fees/student-fee-summary";
import { normalizeFeePayment } from "@/lib/fees/fee-ledger";
import {
  DEFAULT_FEE_CONFIG,
  buildMonthlyPaymentStatus,
  computeMonthlyKPIs,
  getBillingMonths,
  lateFineLedgerSection,
} from "@/lib/feeCalculations";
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
export const preferredRegion = "bom1";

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

async function courseMasterFor(course: string) {
  if (!course) return null;
  return Course.findOne({ code: course.toUpperCase() })
    .select("totalFeePaise durationMonths installmentAmountPaise labChargePaise registrationFeePaise")
    .lean();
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
    const [payments, plan, settings, waivers, charges, courseMaster] = await Promise.all([
      FeePayment.find({ $or: [{ normalizedStCode: stCode }, { stCode }, { studentId: student._id }] })
        .sort({ paymentDate: -1 })
        .lean(),
      StudentFee.findOne({ stCode }).lean(),
      FeeSettings.findOne({ key: "default" }).lean(),
      FeeWaiver.find({ studentId: student._id }).lean(),
      FeeCharge.find({ studentId: student._id }).lean(),
      courseMasterFor(course),
    ]);
    const masterTotal = courseMaster?.totalFeePaise != null ? Number(courseMaster.totalFeePaise) / 100 : null;

    const rule = resolveCourseFee(course, masterTotal);
    const courseFeeTotal =
      Number(plan?.courseFeeTotal ?? 0) ||
      Number(student.totalFee ?? student.fee ?? 0) ||
      rule.totalFee;
    const admissionDate = student.admissionDate ?? student.dateOfAdmission ?? null;
    const courseDurationMonths =
      Number(courseMaster?.durationMonths ?? 0) ||
      Number(plan?.installmentCount ?? 0) ||
      12;
    const monthlyInstallment =
      Number(courseMaster?.installmentAmountPaise ?? 0) / 100 ||
      Number(plan?.installmentAmount ?? 0) ||
      DEFAULT_FEE_CONFIG.monthlyInstallment;
    const monthlyLabCharge =
      Number(courseMaster?.labChargePaise ?? 0) / 100 ||
      DEFAULT_FEE_CONFIG.monthlyLabCharge;
    const monthlyConfig = {
      lateFinePerMonth: Number(settings?.lateFineAmountPerMonth ?? DEFAULT_FEE_CONFIG.lateFinePerMonth),
      fineStartDay: Number(settings?.lateFineCutoffDay ?? DEFAULT_FEE_CONFIG.fineStartDay),
      monthlyInstallment,
      monthlyLabCharge,
    };

    const explicitPaidMonths = new Set<string>();
    let legacyInstallmentPaid = 0;
    let lateFinePaidFromReceipts = 0;
    for (const payment of payments) {
      const normalized = normalizeFeePayment(payment as never, {
        legacyFallback: String(payment.source ?? "").toUpperCase().includes("IMPORT")
          ? "installment"
          : "other",
      });
      lateFinePaidFromReceipts += normalized.lateFinePaid;
      const months = Array.isArray(payment.paidMonths)
        ? payment.paidMonths.filter((month): month is string => /^\d{4}-\d{2}$/.test(String(month)))
        : [];
      if (months.length) {
        for (const month of months) explicitPaidMonths.add(month);
      } else {
        legacyInstallmentPaid += normalized.installmentFee;
      }
    }
    const paidMonths = Array.from(explicitPaidMonths);
    // Legacy receipts never stored month keys. Allocate their recorded
    // installment money FIFO across months that are not explicitly paid so
    // older students still show sensible progress without double-crediting.
    if (legacyInstallmentPaid > 0 && monthlyInstallment > 0) {
      const billingMonths = getBillingMonths({
        admissionDate,
        courseDurationMonths,
        evaluationDate: new Date(),
        config: monthlyConfig,
      });
      let remaining = legacyInstallmentPaid;
      for (const monthKey of billingMonths) {
        if (paidMonths.includes(monthKey)) continue;
        if (remaining + 0.5 < monthlyInstallment) break;
        paidMonths.push(monthKey);
        remaining -= monthlyInstallment;
      }
    }
    const monthlyRows = buildMonthlyPaymentStatus({
      admissionDate,
      courseDurationMonths,
      paidMonths,
      evaluationDate: new Date(),
      config: monthlyConfig,
      lateFinePaid: lateFinePaidFromReceipts,
    });
    const monthlyKpis = computeMonthlyKPIs(monthlyRows);
    const ledger = buildStudentFeeLedger({
      courseFeeTotal,
      discount: plan?.discount ?? 0,
      admissionDate,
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
      lateFineSection: lateFineLedgerSection(
        monthlyRows,
        monthlyKpis,
        waivers.reduce((sum, waiver) => sum + Number(waiver.amount ?? 0), 0),
      ),
    });

    return NextResponse.json({
      ok: true,
      stCode,
      student: {
        id: String(student._id),
        name: String(student.cleanName || student.fullName || student.studentName || ""),
        course,
        courseDuration: String((student as Record<string, unknown>).courseDuration ?? (courseMaster as Record<string, unknown> | null)?.durationLabel ?? (courseDurationMonths ? (courseDurationMonths + " Months") : "")),
        admissionDate: student.admissionDate ?? student.dateOfAdmission ?? null,
      },
      settings: {
        lateFineAmountPerMonth: monthlyConfig.lateFinePerMonth,
        lateFineCutoffDay: monthlyConfig.fineStartDay,
      },
      monthly: {
        rows: monthlyRows,
        kpis: monthlyKpis,
        paidMonths,
        config: monthlyConfig,
        startMonth: monthlyRows[0]?.monthKey ?? "",
        courseDurationMonths,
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
      const chargeId = String(body.chargeId ?? "");
      const chargeDoc = await FeeCharge.findOne({ _id: chargeId, studentId: student._id }).lean();
      if (chargeDoc) {
        await writeDeletionBackup({
          area: "fee-charge",
          requestedBy: actor.id,
          filters: { studentId: String(student._id), chargeId },
          documents: { feeCharges: [chargeDoc] },
        });
      }
      await FeeCharge.deleteOne({ _id: chargeId, studentId: student._id });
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
      const monthKey = String(body.monthKey ?? "");
      const waiverDoc = await FeeWaiver.findOne({ studentId: student._id, monthKey }).lean();
      if (waiverDoc) {
        await writeDeletionBackup({
          area: "fee-waiver",
          requestedBy: actor.id,
          filters: { studentId: String(student._id), monthKey },
          documents: { feeWaivers: [waiverDoc] },
        });
      }
      await FeeWaiver.deleteOne({ studentId: student._id, monthKey });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "UNKNOWN_ACTION" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "FEE_LEDGER_SAVE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
