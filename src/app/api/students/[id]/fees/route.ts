import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { buildStudentFeeSummary, normalizeFeeStCode, normalizeReceiptNo } from "@/lib/fees/student-fee-summary";
import { buildFeePaymentFields, normalizePaymentMode } from "@/lib/fees/fee-ledger";
import { updatePaymentReceipt } from "@/lib/fees/payment-mutation";
import { toMonthKey } from "@/lib/feeCalculations";
import { recalculateStudentFees } from "@/lib/import/fee-aggregate";
import { parseSafeDate } from "@/lib/import/canonical";
import {
  canonicalPurpose,
  resolveCourseFee,
  resolveFeeBucket,
  type FeeBucket
} from "@/lib/student-import/course-fee-rules";
import { allocatePaymentsFIFO, buildInstallments } from "@/lib/student-import/fee-allocation";
import Course from "@/models/Course";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";

export const runtime = "nodejs";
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
    $or: [
      { stCode: code },
      { currentStCode: code },
      { normalizedStCode: code },
      { studentNumber: code },
      { enrollmentNo: code },
      { regnNo: code },
      { studentCode: code },
      { registrationNoHo: code },
      { formNo: code }
    ]
  }).lean();
}

// Imported/legacy student profiles use several registration-code field names.
// Always produce a deterministic non-empty internal key for fee records when
// a profile has no registration number, using its Mongo id as the final fallback.
function resolveStudentFeeCode(student: Record<string, unknown> & { _id: unknown }): string {
  const candidates = [
    student.stCode,
    student.currentStCode,
    student.normalizedStCode,
    student.studentNumber,
    student.enrollmentNo,
    student.regnNo,
    student.studentCode,
    student.registrationNoHo,
    student.formNo,
    student.formNumber,
    student.idCardNumber
  ];
  for (const candidate of candidates) {
    const code = normalizeFeeStCode(candidate);
    if (code) return code;
  }
  const id = String(student._id ?? "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return id ? `ST-${id}` : "";
}

type RawItem = {
  purpose?: unknown;
  type?: unknown;
  feeBucket?: unknown;
  amount?: unknown;
  installmentMonth?: unknown;
};

function normalizeItems(raw: unknown): Array<{ purpose: string; type: string; feeBucket: FeeBucket; amount: number; installmentMonth: string }> {
  const list = Array.isArray(raw) ? (raw as RawItem[]) : [];
  const result: Array<{ purpose: string; type: string; feeBucket: FeeBucket; amount: number; installmentMonth: string }> = [];
  for (const item of list) {
    const amount = Number(item.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const purpose = canonicalPurpose(item.purpose ?? item.type);
    result.push({
      purpose,
      type: String(item.type ?? item.purpose ?? purpose),
      feeBucket: resolveFeeBucket(item.feeBucket ?? purpose),
      amount: Math.round(amount * 100) / 100,
      installmentMonth: String(item.installmentMonth ?? "")
    });
  }
  return result;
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

    const stCode = resolveStudentFeeCode(student as unknown as Record<string, unknown> & { _id: unknown });
    const course = String(student.course || student.courseName || "");
    const [plan, imported, masterTotal] = await Promise.all([
      StudentFee.findOne({ $or: [{ studentId: student._id }, { stCode }, { normalizedStCode: stCode }] }).lean(),
      FeePayment.find({
        $or: [{ normalizedStCode: stCode }, { stCode }, { studentId: student._id }]
      })
        .sort({ paymentDate: -1 })
        .lean(),
      masterTotalForCourse(course)
    ]);

    const summary = buildStudentFeeSummary({
      student: {
        course,
        totalFee: Number(student.totalFee ?? student.fee ?? 0),
        totalFeePaid: Number(student.totalFeesPaid ?? 0),
        dueAmount: Number(student.dueAmount ?? 0)
      },
      plan: plan
        ? {
            courseFeeTotal: plan.courseFeeTotal,
            discount: plan.discount,
            admissionFee: plan.admissionFee,
            registrationFee: plan.registrationFee,
            idCardFee: plan.idCardFee
          }
        : null,
      importedPayments: imported as never,
      manualPayments: (plan?.payments ?? []) as never,
      masterTotal,
      stCode
    });

    const rule = resolveCourseFee(course, masterTotal);
    const schedule = buildInstallments({
      totalFee: summary.payable,
      admissionFee: summary.plan?.admissionFee ?? rule.admissionFee,
      installmentCount: plan?.installmentCount || rule.installmentCount,
      installmentAmount: plan?.installmentAmount || rule.installmentAmount,
      admissionDate: student.admissionDate ?? student.dateOfAdmission ?? null
    });
    const allocation = allocatePaymentsFIFO(
      schedule,
      summary.receipts
        .filter((receipt) => receipt.courseFeePaid > 0)
        .map((receipt) => ({
          amount: receipt.courseFeePaid,
          paymentDate: receipt.paymentDate
        }))
    );
    summary.installments = allocation.installments.map((item) => ({
      index: item.index,
      label: item.label,
      amount: item.amount,
      paid: item.paid,
      balance: item.balance,
      status: item.status,
      dueDate: item.dueDate ? item.dueDate.toISOString() : null
    }));

    return NextResponse.json({
      ok: true,
      student: {
        id: String(student._id),
        stCode,
        name: String(student.cleanName || student.fullName || student.studentName || ""),
        course,
        mobile: String(student.primaryPhone || student.mobileNumber || student.studentMobile || ""),
        address: String(student.address || student.presentAddress || ""),
        admissionDate: student.admissionDate ?? student.dateOfAdmission ?? null
      },
      plan: plan ?? null,
      summary
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "FEE_LOAD_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}


async function nextReceiptNo(): Promise<string> {
  // Generate a unique MR number without relying on a separate counter collection.
  // Uses IST date prefix + random suffix; collision is re-checked by unique key.
  const now = new Date();
  const ist = new Date(now.getTime() + (330 * 60 * 1000));
  const y = String(ist.getUTCFullYear()).slice(-2);
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  for (let i = 0; i < 8; i++) {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    const candidate = `MR${y}${m}${d}${suffix}`;
    const exists = await FeePayment.exists({ normalizedMrNo: normalizeReceiptNo(candidate) });
    if (!exists) return candidate;
  }
  return `MR${Date.now()}`;
}

export async function POST(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("students.update");
    await connectToDatabase();
    const { id } = await params;
    const student = await findStudent(id);
    if (!student) return NextResponse.json({ ok: false, error: "STUDENT_NOT_FOUND" }, { status: 404 });

    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const action = String(body.action ?? (body.courseFeeTotal !== undefined || body.discount !== undefined || body.installmentCount !== undefined ? "plan" : "payment"));

    // Editing an existing receipt: update by its id in both stores instead of
    // creating a duplicate when the MR No. (or any other field) changed.
    const paymentId = String(body.paymentId ?? body.receiptId ?? "").trim();
    if (paymentId) {
      const result = await updatePaymentReceipt({ id: paymentId, body });
      if (!result.ok) {
        return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
      }
      return NextResponse.json({
        ok: true,
        payment: result.payment,
        receipt: result.payment,
        summary: result.summary,
      });
    }

    const stCode = resolveStudentFeeCode(student as unknown as Record<string, unknown> & { _id: unknown });
    const course = String(body.course || student.course || student.courseName || "");
    const masterTotal = await masterTotalForCourse(course);

    // Older fee plans may have a stale/missing stCode but still carry the
    // student's ObjectId. Look up by both stable identity and registration
    // code so we never create a second StudentFee for the same student.
    let plan = await StudentFee.findOne({
      $or: [{ studentId: student._id }, { stCode }, { normalizedStCode: stCode }]
    });
    if (!plan) {
      try {
        plan = await StudentFee.create({
          studentId: student._id,
          stCode,
          normalizedStCode: stCode,
          course,
          courseFeeTotal: Number(student.totalFee ?? student.fee ?? 0) || resolveCourseFee(course, masterTotal).totalFee
        });
      } catch (createError) {
        // Protect against simultaneous receipt requests: another request may
        // have inserted the unique student fee account after our first lookup.
        if (!(createError instanceof Error && "code" in createError && createError.code === 11000)) {
          throw createError;
        }
        plan = await StudentFee.findOne({
          $or: [{ studentId: student._id }, { stCode }, { normalizedStCode: stCode }]
        });
        if (!plan) throw createError;
      }
    }

    // Legacy fee plans can be found by studentId even when their required
    // stCode was never populated. Repair the existing document before ANY
    // save (both plan edits and receipt entries), otherwise Mongoose rejects
    // it with "StudentFee validation failed: stCode is required".
    if (!stCode) {
      return NextResponse.json({ ok: false, error: "STUDENT_REGISTRATION_CODE_UNRESOLVED" }, { status: 422 });
    }
    if (!plan.stCode || !String(plan.stCode).trim()) plan.stCode = stCode;
    if (!plan.normalizedStCode || !String(plan.normalizedStCode).trim()) plan.normalizedStCode = stCode;
    if (!plan.studentId) plan.studentId = student._id as never;

    if (action === "plan") {
      const rule = resolveCourseFee(course, masterTotal);
      const courseFeeTotal = Number(body.courseFeeTotal ?? plan.courseFeeTotal ?? rule.totalFee);
      const discount = Math.max(0, Number(body.discount ?? plan.discount ?? 0));
      const admissionFee = Math.max(0, Number(body.admissionFee ?? plan.admissionFee ?? rule.admissionFee));
      const registrationFee = Math.max(0, Number(body.registrationFee ?? plan.registrationFee ?? 0));
      const idCardFee = Math.max(0, Number(body.idCardFee ?? plan.idCardFee ?? 0));
      const installmentCount = Math.max(0, Math.floor(Number(body.installmentCount ?? plan.installmentCount ?? rule.installmentCount)));
      const installmentAmount = Math.max(0, Number(body.installmentAmount ?? plan.installmentAmount ?? rule.installmentAmount));
      if (Number.isFinite(courseFeeTotal)) plan.courseFeeTotal = courseFeeTotal;
      if (Number.isFinite(discount)) plan.discount = discount;
      if (Number.isFinite(admissionFee)) plan.admissionFee = admissionFee;
      if (Number.isFinite(registrationFee)) plan.registrationFee = registrationFee;
      if (Number.isFinite(idCardFee)) plan.idCardFee = idCardFee;
      if (Number.isFinite(installmentCount)) plan.installmentCount = installmentCount;
      if (Number.isFinite(installmentAmount)) plan.installmentAmount = installmentAmount;
      plan.course = course;
      await plan.save();
      await recalculateStudentFees(student._id);
      return NextResponse.json({ ok: true, plan });
    }

    const items = normalizeItems(body.items);
    const hasStructuredInput =
      body.admissionFee !== undefined ||
      body.installmentFee !== undefined ||
      body.otherFees !== undefined;
    if (!items.length && hasStructuredInput) {
      const structured = buildFeePaymentFields({
        admissionFee: body.admissionFee,
        installmentFee: body.installmentFee,
        otherFees: body.otherFees,
        paymentDate: body.paymentDate,
        paymentMode: body.paymentMode,
        installmentMonth: body.installmentMonth,
      });
      items.push(...normalizeItems(structured.items));
    }
    const bodyAmount = Number(body.amount ?? body.amountPaid ?? body.amtPaid ?? 0);
    const totalAmount = items.length
      ? Math.round(items.reduce((sum, item) => sum + item.amount, 0) * 100) / 100
      : Number.isFinite(bodyAmount) && bodyAmount > 0
        ? Math.round(bodyAmount * 100) / 100
        : 0;
    let receiptNo = String(body.receiptNo ?? body.mrNo ?? "").trim();
    if (!receiptNo) receiptNo = await nextReceiptNo();
    const normalizedMrNo = normalizeReceiptNo(receiptNo);
    const date = parseSafeDate(body.paymentDate ?? new Date());
    if (!normalizedMrNo || !totalAmount || !date.date) {
      return NextResponse.json({ ok: false, error: "INVALID_PAYMENT", detail: { hasReceipt: Boolean(normalizedMrNo), totalAmount, hasDate: Boolean(date?.date) } }, { status: 400 });
    }
    if (!items.length) {
      items.push({
        purpose: "Other",
        type: "Other",
        feeBucket: "INSTITUTE_EXTRA",
        amount: totalAmount,
        installmentMonth: String(body.installmentMonth ?? "")
      });
    }

    const hasCourse = items.some((item) => item.feeBucket === "COURSE_FEE");
    const hasExtra = items.some((item) => item.feeBucket === "INSTITUTE_EXTRA");
    const bucket: FeeBucket | "MIXED" = hasCourse && hasExtra ? "MIXED" : hasExtra ? "INSTITUTE_EXTRA" : "COURSE_FEE";
    const breakup = {
      admissionFee: items.filter((item) => item.purpose === "Admission Fee").reduce((sum, item) => sum + item.amount, 0),
      installment: items.filter((item) => item.purpose === "Installment").reduce((sum, item) => sum + item.amount, 0),
      courseFee: items.filter((item) => item.purpose === "Course Fee" || item.purpose === "Tuition Fee").reduce((sum, item) => sum + item.amount, 0),
      registrationFee: items.filter((item) => item.purpose === "Registration Fee").reduce((sum, item) => sum + item.amount, 0),
      idCardFee: items.filter((item) => item.purpose === "ID Card Fee").reduce((sum, item) => sum + item.amount, 0),
      labCharge: items.filter((item) => item.purpose === "Lab Charge").reduce((sum, item) => sum + item.amount, 0),
      lateFine: items.filter((item) => item.purpose === "Late Fine").reduce((sum, item) => sum + item.amount, 0),
      other: items.filter((item) => item.purpose === "Other").reduce((sum, item) => sum + item.amount, 0)
    };

    const paidMonths = Array.isArray(body.paidMonths)
      ? (body.paidMonths as unknown[])
          .map((month) => String(month))
          .filter((month) => /^\d{4}-\d{2}$/.test(month))
      : [];
    if (!paidMonths.length) {
      const inferredMonth = toMonthKey(body.installmentMonth);
      if (inferredMonth) paidMonths.push(inferredMonth);
    }
    const transactionId = String(
      body.transactionId ?? body.utr ?? body.referenceNumber ?? ""
    ).trim();
    const paymentMode = normalizePaymentMode(body.paymentMode ?? body.paymentMethod);
    if (paymentMode === "ONLINE" && !transactionId) {
      return NextResponse.json({ ok: false, error: "TRANSACTION_ID_REQUIRED" }, { status: 400 });
    }
    const otherFeesInput = (body.otherFees ?? {}) as Record<string, unknown>;
    const registrationFee = Math.max(
      0,
      Number(body.registrationFee ?? otherFeesInput.registrationFee ?? 0) || 0
    );
    const labCharge = Math.max(0, Number(otherFeesInput.labCharge ?? 0) || 0);
    const lateFine = Math.max(0, Number(otherFeesInput.lateFine ?? 0) || 0);

    const paymentFields = {
      receiptNo,
      normalizedMrNo,
      paymentDate: date.date,
      paymentMethod: paymentMode,
      referenceNumber: String(body.referenceNumber ?? transactionId),
      transactionId,
      installmentMonth: String(body.installmentMonth ?? ""),
      paidMonths,
      registrationFee,
      labCharge,
      lateFine,
      note: String(body.note ?? ""),
      items,
      totalAmount
    };

    const existingIndex = plan.payments.findIndex((payment) => normalizeReceiptNo(payment.receiptNo) === normalizedMrNo);
    if (existingIndex >= 0) {
      plan.payments[existingIndex].set(paymentFields);
    } else {
      plan.payments.push({ ...paymentFields, createdBy: new mongoose.Types.ObjectId(actor.id) } as never);
    }
    plan.course = course;
    plan.normalizedStCode = stCode;
    plan.studentId = student._id as never;
    await plan.save();

    const normalizedPaymentKey = `${stCode}|${normalizedMrNo}`;
    const ledgerFields = buildFeePaymentFields({
      admissionFee: body.admissionFee,
      installmentFee: body.installmentFee,
      otherFees: body.otherFees,
      amountPaid: totalAmount,
      paymentDate: date.date,
      paymentMode: body.paymentMode ?? body.paymentMethod,
      installmentMonth: body.installmentMonth,
      items,
      legacyFallback: "other",
    });
    const lateFineMonthsPaid = Array.isArray(body.lateFineMonthsPaid)
      ? (body.lateFineMonthsPaid as unknown[])
          .map((month) => String(month))
          .filter((month) => /^\d{4}-\d{2}$/.test(month))
      : paidMonths;
    const paymentSet = {
      stCode,
      normalizedStCode: stCode,
      studentId: student._id,
      studentNameClean: String(student.cleanName || student.fullName || ""),
      rawStudentName: String(body.studentName ?? student.fullName ?? ""),
      course,
      amountPaid: totalAmount,
      mrNo: receiptNo,
      normalizedMrNo,
      normalizedPaymentKey,
      paymentDate: date.date,
      isMappedToStudent: true,
      source: "MANUAL",
      feeBucket: bucket,
      admissionFee: ledgerFields.admissionFee,
      installmentFee: ledgerFields.installmentFee,
      mainFeeTotal: ledgerFields.mainFeeTotal,
      otherFees: ledgerFields.otherFees,
      otherFeesTotal: ledgerFields.otherFeesTotal,
      lateFinePaid: ledgerFields.lateFinePaid,
      lateFineMonthsPaid,
      paidMonths,
      transactionId,
      registrationFee: ledgerFields.otherFees.registrationFee,
      amtPaid: totalAmount,
      totalAmount,
      financialYear: ledgerFields.financialYear,
      paymentDateKey: ledgerFields.paymentDateKey,
      items,
      breakup,
      installmentMonth: String(body.installmentMonth ?? ""),
      paymentMode,
      referenceNumber: String(body.referenceNumber ?? transactionId),
      note: String(body.note ?? ""),
      createdBy: actor.id
    };
    const existingPayment = await FeePayment.findOne({
      $or: [{ normalizedPaymentKey }, { stCode, normalizedMrNo }, { stCode, mrNo: receiptNo }]
    });
    if (existingPayment) {
      await FeePayment.updateOne({ _id: existingPayment._id }, { $set: paymentSet });
    } else {
      try {
        await FeePayment.create(paymentSet);
      } catch (createErr) {
        // Handle rare duplicate-key race by updating the existing record.
        if (createErr && typeof createErr === "object" && "code" in createErr && (createErr as { code?: number }).code === 11000) {
          await FeePayment.updateOne({ $or: [{ normalizedPaymentKey }, { stCode, normalizedMrNo }] }, { $set: paymentSet });
        } else {
          throw createErr;
        }
      }
    }

    let recalcWarning = "";
    try {
      await recalculateStudentFees(student._id);
    } catch (recalcError) {
      recalcWarning = recalcError instanceof Error ? recalcError.message : "RECALC_FAILED";
      console.error("[students/fees:recalc]", recalcWarning);
    }

    const updatedStudent = await Student.findById(student._id).select("totalFee dueAmount totalFeesPaid feeStatus").lean();
    return NextResponse.json({
      ok: true,
      receipt: { ...paymentFields, paidMonths, transactionId, stCode, bucket },
      summary: {
        courseFee: items.filter((item) => item.feeBucket === "COURSE_FEE").reduce((sum, item) => sum + item.amount, 0),
        instituteExtra: items.filter((item) => item.feeBucket === "INSTITUTE_EXTRA").reduce((sum, item) => sum + item.amount, 0),
        due: Number(updatedStudent?.dueAmount ?? 0),
        totalFee: Number(updatedStudent?.totalFee ?? 0),
        totalPaid: Number(updatedStudent?.totalFeesPaid ?? 0),
        feeStatus: String(updatedStudent?.feeStatus ?? ""),
      },
      ...(recalcWarning ? { warning: recalcWarning } : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "FEE_SAVE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}


export async function PUT(request: Request, context: Params) {
  return POST(request, context);
}
