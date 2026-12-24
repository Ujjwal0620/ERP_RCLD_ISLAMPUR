import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { buildStudentFeeSummary, normalizeFeeStCode, normalizeReceiptNo } from "@/lib/fees/student-fee-summary";
import { istDateKey } from "@/lib/ist-date";
import { resolveCourseFee } from "@/lib/student-import/course-fee-rules";
import { buildStudentFeeReceiptData, cumulativeCoursePaidTillReceipt, type ReceiptRowLike, type StudentFeeReceiptData } from "@/lib/fees/receipt-data";
import Course from "@/models/Course";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";

export type DualStoreReceiptResult = {
  data: StudentFeeReceiptData;
  studentName: string;
  stCode: string;
  courseName: string;
};

const text = (value: unknown) => String(value ?? "").trim();

/**
 * Read-only dual-store receipt lookup: resolves a receipt by FeePayment._id OR
 * StudentFee.payments[]._id (matching the dual-store sync logic), computes the
 * course fee & running main-fee total as of that receipt, and returns the
 * typed receipt payload. Never mutates any database document.
 */
export async function resolveDualStoreReceipt(
  studentKey: string,
  entryId: string,
): Promise<DualStoreReceiptResult | null> {
  if (!mongoose.isValidObjectId(entryId)) return null;
  await connectToDatabase();
  const code = normalizeFeeStCode(studentKey);
  const student = mongoose.isValidObjectId(studentKey)
    ? await Student.findById(studentKey).lean()
    : await Student.findOne({
        $or: [
          { stCode: code },
          { currentStCode: code },
          { normalizedStCode: code },
          { studentNumber: code },
          { enrollmentNo: code },
          { regnNo: code },
          { studentCode: code },
          { registrationNoHo: code },
          { formNo: code },
        ],
      }).lean();
  if (!student) return null;

  const stCode = normalizeFeeStCode(
    student.stCode ?? student.normalizedStCode ?? student.studentNumber ?? code,
  );
  const courseName = text(student.course ?? student.courseName);

  const [payment, plan, courseMaster] = await Promise.all([
    FeePayment.findOne({
      _id: entryId,
      $or: [{ studentId: student._id }, { stCode }, { normalizedStCode: stCode }],
    }).lean(),
    StudentFee.findOne({ $or: [{ studentId: student._id }, { stCode }, { normalizedStCode: stCode }] }).lean(),
    courseName
      ? Course.findOne({ code: courseName.toUpperCase() }).select("duration durationMonths durationLabel totalFeePaise").lean()
      : Promise.resolve(null),
  ]);

  const planPayment = plan?.payments?.find(
    (item: { _id?: unknown }) => String(item?._id ?? "") === entryId,
  );
  const target = (payment ?? planPayment) as Record<string, unknown> | null;
  if (!target) return null;

  const imported = (await FeePayment.find({
    $or: [{ normalizedStCode: stCode }, { stCode }, { studentId: student._id }],
  }).lean()) as unknown as Array<Record<string, unknown>>;
  const planPayments = ((plan?.payments ?? []) as unknown as Array<Record<string, unknown>>);
  const allRows: ReceiptRowLike[] = [
    ...imported.map((doc) => ({
      ...doc,
      id: String(doc._id ?? ""),
      feePaymentId: String(doc._id ?? ""),
      mrNo: text(doc.mrNo ?? doc.receiptNo ?? doc.normalizedMrNo),
      paymentDate: (doc.paymentDate ?? doc.paidAt ?? null) as string | Date | null,
      amountPaid: Number(doc.amountPaid ?? doc.totalAmount ?? doc.amtPaid ?? 0),
      course: text(doc.course),
      createdAt: (doc.createdAt ?? null) as Date | null,
    })),
    ...planPayments.map((item) => ({
      ...item,
      id: String(item._id ?? ""),
      planPaymentId: String(item._id ?? ""),
      mrNo: text(item.mrNo ?? item.receiptNo ?? item.normalizedMrNo),
      paymentDate: (item.paymentDate ?? null) as string | Date | null,
      amountPaid: Number(item.amountPaid ?? item.totalAmount ?? 0),
      createdAt: (item.createdAt ?? null) as Date | null,
    })),
  ];

  // Deduplicate mirrored rows by normalized MR No + IST date, keeping the
  // structured FeePayment copy when both stores hold the same receipt.
  const dedup = new Map<string, ReceiptRowLike>();
  for (const row of allRows) {
    const key = `${normalizeReceiptNo(row.mrNo)}|${row.paymentDate ? istDateKey(row.paymentDate as Date) : ""}`;
    const existing = dedup.get(key);
    if (!existing || (row.feePaymentId && !existing.feePaymentId)) dedup.set(key, row);
  }

  const targetKey = `${normalizeReceiptNo(text(target.mrNo ?? target.receiptNo))}|${
    target.paymentDate ? istDateKey(target.paymentDate as Date) : ""
  }`;
  const matched = dedup.get(targetKey);
  const targetRow: ReceiptRowLike = matched
    ? { ...matched, id: entryId }
    : {
        ...target,
        id: entryId,
        mrNo: text(target.mrNo ?? target.receiptNo),
        paymentDate: (target.paymentDate ?? null) as string | Date | null,
        amountPaid: Number(target.amountPaid ?? target.totalAmount ?? 0),
      };
  if (matched) dedup.set(targetKey, targetRow);
  const uniqueRowsForCumulative = [...dedup.values()];

  const summary = buildStudentFeeSummary({
    student: {
      course: courseName,
      totalFee: Number(student.totalFee ?? student.fee ?? 0),
      totalFeePaid: Number(student.totalFeesPaid ?? 0),
      dueAmount: Number(student.dueAmount ?? 0),
    },
    plan: plan
      ? {
          courseFeeTotal: plan.courseFeeTotal,
          discount: plan.discount,
          admissionFee: plan.admissionFee,
          registrationFee: plan.registrationFee,
          idCardFee: plan.idCardFee,
        }
      : null,
    importedPayments: imported as never,
    manualPayments: (plan?.payments ?? []) as never,
    masterTotal: courseMaster?.totalFeePaise != null ? Number(courseMaster.totalFeePaise) / 100 : null,
    stCode,
  });

  const courseDuration =
    text(student.courseDuration) ||
    text(courseMaster?.durationLabel) ||
    (courseMaster?.durationMonths ? `${courseMaster.durationMonths} Months` : "");

  const data = buildStudentFeeReceiptData({
    row: targetRow,
    allRows: uniqueRowsForCumulative,
    studentName: text(student.cleanName ?? student.fullName ?? student.studentName),
    stCode,
    courseName,
    courseDuration,
    courseFee: summary.payable || resolveCourseFee(courseName, courseMaster?.totalFeePaise != null ? Number(courseMaster.totalFeePaise) / 100 : null).totalFee,
    feesPaidTillDateOverride: cumulativeCoursePaidTillReceipt(uniqueRowsForCumulative, entryId),
  });

  return {
    data,
    studentName: data.studentName,
    stCode: data.stCode,
    courseName,
  };
}
