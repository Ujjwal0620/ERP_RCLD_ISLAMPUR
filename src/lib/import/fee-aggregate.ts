import mongoose from "mongoose";
import Course from "@/models/Course";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";
import { buildStudentFeeSummary, normalizeFeeStCode } from "@/lib/fees/student-fee-summary";

const toNumber = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

type StudentLean = {
  _id: unknown;
  stCode?: string | null;
  normalizedStCode?: string | null;
  studentNumber?: string | null;
  course?: string | null;
  courseName?: string | null;
  totalFee?: number | null;
  fee?: number | null;
};

async function masterFeeForCourse(course: string): Promise<number | null> {
  if (!course) return null;
  const master = await Course.findOne({
    $or: [
      { code: course.toUpperCase() },
      { code: String(course).toUpperCase() },
      { name: course }
    ]
  }).select("totalFeePaise").lean();
  if (!master || master.totalFeePaise == null) return null;
  return Number(master.totalFeePaise) / 100;
}

/**
 * Deterministically recompute a student's fee totals from the deduplicated
 * payment records. No $inc is used, so repeated imports are safe.
 */
export async function recalculateStudentFees(studentId: unknown): Promise<void> {
  if (!studentId) return;
  const student = await Student.findById(studentId)
    .select("_id stCode normalizedStCode studentNumber course courseName totalFee fee")
    .lean<StudentLean>();
  if (!student) return;

  const stCode = normalizeFeeStCode(student.stCode || student.normalizedStCode || student.studentNumber);
  const course = String(student.course || student.courseName || "");

  const [imported, planByCode, masterTotal] = await Promise.all([
    stCode
      ? FeePayment.find({ $or: [{ normalizedStCode: stCode }, { stCode: stCode }, { studentId: student._id }] })
          .select("stCode normalizedStCode mrNo normalizedMrNo financialYear paymentDate paymentDateKey amountPaid amtPaid totalAmount admissionFee installmentFee mainFeeTotal otherFees otherFeesTotal lateFinePaid course source items breakup installmentMonth paymentMode paymentMethod referenceNumber note")
          .lean()
      : FeePayment.find({ studentId: student._id })
          .select("stCode normalizedStCode mrNo normalizedMrNo financialYear paymentDate paymentDateKey amountPaid amtPaid totalAmount admissionFee installmentFee mainFeeTotal otherFees otherFeesTotal lateFinePaid course source items breakup installmentMonth paymentMode paymentMethod referenceNumber note")
          .lean(),
    stCode
      ? StudentFee.findOne({ $or: [{ stCode }, { normalizedStCode: stCode }] }).lean()
      : StudentFee.findOne({ studentId: student._id }).lean(),
    masterFeeForCourse(course)
  ]);
  // Legacy plans sometimes carry a blank/stale stCode but still reference the
  // student by ObjectId; always fall back so the summary includes their receipts.
  const plan = planByCode ?? (await StudentFee.findOne({ studentId: student._id }).lean());
  const summary = buildStudentFeeSummary({
    student: {
      course,
      totalFee: toNumber(student.totalFee) || toNumber(student.fee),
      totalFeePaid: 0,
      dueAmount: 0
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

  const courseFeeTotal = summary.courseFeeTotal || toNumber(student.totalFee) || toNumber(student.fee);
  // Use the deduplicated receipt list (manual plan copies included) so the
  // "last payment date" is correct even when only the plan copy exists.
  const lastRow = summary.receipts.reduce<Date | null>((latest, receipt) => {
    const date = receipt.paymentDate ? new Date(receipt.paymentDate) : null;
    return date && !Number.isNaN(date.getTime()) && (!latest || date > latest) ? date : latest;
  }, null);

  await Promise.all([
    Student.updateOne(
      { _id: student._id },
      {
        $set: {
          totalFee: courseFeeTotal,
          fee: courseFeeTotal,
          totalFeesPaid: summary.totalCollected,
          totalPaid: summary.totalCollected,
          dueAmount: summary.due,
          mainFeeTotal: courseFeeTotal,
          mainFeePaid: summary.mainFeePaid,
          mainFeeDue: summary.due,
          otherFeesTotal: summary.otherFeesTotal,
          otherFeesPaid: summary.otherFeesTotal,
          otherFeesDue: summary.otherFeesDue,
          lateFinePaid: summary.lateFinePaid,
          lateFineDue: 0,
          feeBreakdown: summary.otherFees,
          feePaymentsCount: summary.receipts.length,
          lastPaymentDate: lastRow,
          hasFeesMapped: summary.receipts.length > 0,
          feeStatus: summary.receipts.length === 0 && courseFeeTotal <= 0 ? "N/A" : summary.feeStatus
        }
      }
    ),
    plan
      ? StudentFee.updateOne(
          { _id: plan._id },
          {
            $set: {
              courseFeeTotal,
              feeStatus: summary.feeStatus
            }
          }
        )
      : Promise.resolve()
  ]);
}

export async function recalculateStudentFeesByStCode(stCode: unknown): Promise<boolean> {
  const code = normalizeFeeStCode(stCode);
  if (!code) return false;
  const student = await Student.findOne({
    $or: [{ stCode: code }, { normalizedStCode: code }, { studentNumber: code }]
  }).select("_id").lean();
  if (!student) return false;
  await recalculateStudentFees(student._id);
  return true;
}

/**
 * Recalculate a student's cached fee totals for a receipt that may only carry
 * a registration code (imported payments sometimes have no `studentId`).
 * Returns true when a student was found and recalculated.
 */
export async function recalculateStudentFeesForPayment(payment: {
  studentId?: unknown;
  stCode?: unknown;
  normalizedStCode?: unknown;
}): Promise<boolean> {
  if (payment.studentId && mongoose.isValidObjectId(payment.studentId)) {
    const exists = await Student.exists({ _id: payment.studentId });
    if (exists) {
      await recalculateStudentFees(payment.studentId);
      return true;
    }
  }
  const code = normalizeFeeStCode(payment.stCode || payment.normalizedStCode);
  if (!code) return false;
  return recalculateStudentFeesByStCode(code);
}

type BulkGroup = {
  _id: unknown;
  coursePaid: number;
  otherPaid: number;
  lateFinePaid: number;
  totalPaid: number;
  count: number;
  last: Date | null;
};

/**
 * Bulk deterministic recalculation used after a bulk import. Course-fee paid
 * is derived from item buckets (with legacy breakup fallback). Institute extra
 * charges are collected but never reduce the course balance due.
 */
export async function bulkRecalculateStudentFees(stCodes?: string[]): Promise<number> {
  const codes = stCodes?.map((code) => normalizeFeeStCode(code)).filter(Boolean);
  const match: Record<string, unknown> = { studentId: { $ne: null } };
  if (codes?.length) match.$or = [{ normalizedStCode: { $in: codes } }, { stCode: { $in: codes } }];

  const groups = await FeePayment.aggregate<BulkGroup>([
    { $match: match },
    {
      $project: {
        studentId: 1,
        paymentDate: 1,
        totalPaid: { $ifNull: ["$amountPaid", 0] },
        coursePaid: {
          $cond: [
            { $ne: [{ $ifNull: ["$mainFeeTotal", null] }, null] },
            "$mainFeeTotal",
            {
              $cond: [
                { $gt: [{ $size: { $ifNull: ["$items", []] } }, 0] },
                {
                  $sum: {
                    $map: {
                      input: "$items",
                      as: "item",
                      in: { $cond: [{ $eq: ["$$item.feeBucket", "COURSE_FEE"] }, "$$item.amount", 0] }
                    }
                  }
                },
                {
                  $cond: [
                    {
                      $gt: [
                        {
                          $add: [
                            { $ifNull: ["$breakup.admissionFee", 0] },
                            { $ifNull: ["$breakup.installment", 0] },
                            { $ifNull: ["$breakup.courseFee", 0] },
                            { $ifNull: ["$breakup.registrationFee", 0] },
                            { $ifNull: ["$breakup.idCardFee", 0] },
                            { $ifNull: ["$breakup.labCharge", 0] },
                            { $ifNull: ["$breakup.lateFine", 0] },
                            { $ifNull: ["$breakup.other", 0] }
                          ]
                        },
                        0
                      ]
                    },
                    {
                      $add: [
                        { $ifNull: ["$breakup.admissionFee", 0] },
                        { $ifNull: ["$breakup.installment", 0] },
                        { $ifNull: ["$breakup.courseFee", 0] }
                      ]
                    },
                    "$amountPaid"
                  ]
                }
              ]
            }
          ]
        },
        lateFinePaid: {
          $ifNull: ["$otherFees.lateFine", { $ifNull: ["$breakup.lateFine", 0] }]
        }
      }
    },
    {
      $project: {
        studentId: 1,
        paymentDate: 1,
        totalPaid: 1,
        coursePaid: 1,
        lateFinePaid: 1,
        otherPaid: { $subtract: ["$totalPaid", "$coursePaid"] }
      }
    },
    {
      $group: {
        _id: "$studentId",
        coursePaid: { $sum: "$coursePaid" },
        otherPaid: { $sum: "$otherPaid" },
        lateFinePaid: { $sum: "$lateFinePaid" },
        totalPaid: { $sum: "$totalPaid" },
        count: { $sum: 1 },
        last: { $max: "$paymentDate" }
      }
    }
  ]);

  const groupMap = new Map(groups.map((group) => [String(group._id), group]));
  const studentFilter = codes?.length
    ? {
        $or: [
          { stCode: { $in: codes } },
          { normalizedStCode: { $in: codes } },
          { studentNumber: { $in: codes } }
        ]
      }
    : {};
  const students = await Student.find(studentFilter).select("_id totalFee fee").lean();
  const ops = students.map((student) => {
    const group = groupMap.get(String(student._id));
    const coursePaid = Number(group?.coursePaid ?? 0);
    const totalPaid = Number(group?.totalPaid ?? 0);
    const otherPaid = Math.max(0, Number(group?.otherPaid ?? totalPaid - coursePaid));
    const lateFinePaid = Number(group?.lateFinePaid ?? 0);
    const count = Number(group?.count ?? 0);
    const totalFee = toNumber(student.totalFee) || toNumber(student.fee);
    const due = Math.max(0, totalFee - coursePaid);
    const feeStatus =
      totalFee <= 0 && count === 0
        ? "N/A"
        : due <= 0
          ? "Paid"
          : coursePaid > 0
            ? "Partial"
            : "Not Paid";
    return {
      updateOne: {
        filter: { _id: student._id },
        update: {
          $set: {
            totalFeesPaid: totalPaid,
            totalPaid,
            dueAmount: due,
            mainFeeTotal: totalFee,
            mainFeePaid: coursePaid,
            mainFeeDue: due,
            otherFeesTotal: otherPaid,
            otherFeesPaid: otherPaid,
            otherFeesDue: 0,
            lateFinePaid,
            lateFineDue: 0,
            feePaymentsCount: count,
            lastPaymentDate: group?.last ?? null,
            hasFeesMapped: count > 0,
            feeStatus
          }
        }
      }
    };
  });
  if (ops.length) await Student.bulkWrite(ops as never, { ordered: false });
  return ops.length;
}
