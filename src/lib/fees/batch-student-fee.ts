import Course from "@/models/Course";
import FeePayment from "@/models/FeePayment";
import StudentFee from "@/models/StudentFee";
import { buildStudentFeeSummary, normalizeFeeStCode } from "@/lib/fees/student-fee-summary";
import { resolveCourseFee } from "@/lib/student-import/course-fee-rules";

type AnyObj = Record<string, unknown>;

export type BatchRosterFee = {
  // Canonical names used by the printed batch sheet / fee register.
  totalFees: number;
  totalPaid: number;
  totalDueFees: number;
  monthlyInstallment: number;
  monthlyFeesDue: number;
  previousDue: number;
  dueTillNow: number;
  // Original names kept so existing roster/workspace callers keep working.
  totalFee: number;
  paid: number;
  due: number;
  monthlyDuePrevious: number;
  monthlyDueCurrent: number;
  monthlyDueTotal: number;
  feeStatus: string;
};

function num(v: unknown) { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; }
function pickCode(student: AnyObj): string {
  for (const k of ["stCode", "currentStCode", "normalizedStCode", "studentNumber", "enrollmentNo", "regnNo", "studentCode", "registrationNoHo", "formNo"]) {
    const c = normalizeFeeStCode(student[k]);
    if (c) return c;
  }
  return "";
}
function monthDiff(from: Date, to: Date) {
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) + 1;
}

export async function buildBatchRosterFees(students: AnyObj[], asOfDate: Date): Promise<Map<string, BatchRosterFee>> {
  const ids = students.map((s) => s._id);
  const codes = students.map((s) => pickCode(s)).filter(Boolean);
  const courseCodes = [...new Set(students.map((s) => String(s.courseCode || s.courseName || s.course || "").trim().toUpperCase()).filter(Boolean))];

  const [plans, imported, courses] = await Promise.all([
    StudentFee.find({ $or: [{ studentId: { $in: ids } }, { stCode: { $in: codes } }, { normalizedStCode: { $in: codes } }] }).lean(),
    FeePayment.find({ $or: [{ normalizedStCode: { $in: codes } }, { stCode: { $in: codes } }, { studentId: { $in: ids } }] }).lean(),
    Course.find({ code: { $in: courseCodes } }).select("code name totalFeePaise monthlyInstallment monthlyFee durationMonths semesterPlans installmentAmountPaise installmentCount").lean(),
  ]);

  const plansByStudent = new Map<string, AnyObj>();
  const plansByCode = new Map<string, AnyObj>();
  for (const p of plans as AnyObj[]) {
    if (p.studentId) plansByStudent.set(String(p.studentId), p);
    const c = normalizeFeeStCode(p.stCode || p.normalizedStCode);
    if (c) plansByCode.set(c, p);
  }
  const importedByStudent = new Map<string, AnyObj[]>();
  for (const r of imported as AnyObj[]) {
    const keys = [r.studentId ? String(r.studentId) : "", normalizeFeeStCode(r.normalizedStCode || r.stCode)].filter(Boolean);
    for (const k of keys) { const arr = importedByStudent.get(k) || []; arr.push(r); importedByStudent.set(k, arr); }
  }
  const courseByCode = new Map<string, AnyObj>();
  for (const c of courses as AnyObj[]) courseByCode.set(String(c.code || "").toUpperCase(), c);

  const out = new Map<string, BatchRosterFee>();
  for (const student of students) {
    const id = String(student._id);
    const stCode = pickCode(student);
    const courseCode = String(student.courseCode || student.courseName || student.course || student.currentCourse || "").trim().toUpperCase();
    const course = courseByCode.get(courseCode);
    const masterTotal = course && (course as AnyObj).totalFeePaise != null ? Number((course as AnyObj).totalFeePaise) / 100 : null;
    const plan = (plansByStudent.get(id) || (stCode ? plansByCode.get(stCode) : undefined)) as AnyObj | undefined;
    const importedPayments = [...(importedByStudent.get(id) || []), ...(stCode ? (importedByStudent.get(stCode) || []) : [])]
      .filter((v, i, arr) => arr.findIndex((x) => String(x._id) === String(v._id)) === i);

    const summary = buildStudentFeeSummary({
      student: { course: courseCode, totalFee: num(student.totalFee ?? student.fee), totalFeePaid: num(student.totalFeesPaid), dueAmount: num(student.dueAmount) },
      plan: plan ? { courseFeeTotal: plan.courseFeeTotal, discount: plan.discount, admissionFee: plan.admissionFee, registrationFee: plan.registrationFee, idCardFee: plan.idCardFee } : null,
      importedPayments: importedPayments as never[],
      manualPayments: ((plan?.payments as unknown[]) ?? []) as never[],
      masterTotal,
      stCode,
    });

    const rule = resolveCourseFee(courseCode, masterTotal);
    let monthlyInstallment = 0;
    const planInstallment = num(plan?.installmentAmount);
    if (planInstallment > 0) monthlyInstallment = planInstallment;
    else if (num((course as AnyObj)?.monthlyInstallment) > 0) monthlyInstallment = num((course as AnyObj)?.monthlyInstallment);
    else if (num((course as AnyObj)?.monthlyFee) > 0) monthlyInstallment = num((course as AnyObj)?.monthlyFee);
    else if (num((course as AnyObj)?.installmentAmountPaise) > 0) monthlyInstallment = num((course as AnyObj)?.installmentAmountPaise) / 100;
    else if (num(rule.installmentAmount) > 0) monthlyInstallment = num(rule.installmentAmount);
    else {
      const duration = Math.max(0, num((course as AnyObj)?.durationMonths));
      if (duration > 0 && summary.payable > 0) monthlyInstallment = Math.ceil(summary.payable / duration);
    }

    const admissionDate = (plan?.admissionDate ? new Date(String(plan.admissionDate)) : null)
      || (student.admissionDate ? new Date(String(student.admissionDate)) : null)
      || (student.dateOfAdmission ? new Date(String(student.dateOfAdmission)) : null)
      || null;
    let monthlyDuePrevious = 0;
    let monthlyDueCurrent = 0;
    let monthlyDueTotal = 0;
    if (monthlyInstallment > 0 && admissionDate && !Number.isNaN(admissionDate.getTime())) {
      const duration = Math.max(0, num((course as AnyObj)?.durationMonths)) || Math.max(0, num(plan?.installmentCount)) || 0;
      let elapsed = monthDiff(new Date(admissionDate.getFullYear(), admissionDate.getMonth(), 1), new Date(asOfDate.getFullYear(), asOfDate.getMonth(), 1));
      if (elapsed < 0) elapsed = 0;
      if (duration > 0) elapsed = Math.min(elapsed, duration);
      const shouldHavePaid = Math.min(monthlyInstallment * elapsed, summary.payable);
      const paidTowardCourse = Math.max(0, summary.coursePaid - Math.max(0, plan ? num(plan.discount) : 0));
      const totalDueTillDate = Math.max(0, Math.min(shouldHavePaid - paidTowardCourse, summary.due));
      monthlyDueCurrent = Math.min(monthlyInstallment, totalDueTillDate);
      monthlyDuePrevious = Math.max(0, totalDueTillDate - monthlyDueCurrent);
      monthlyDueTotal = totalDueTillDate;
    } else {
      monthlyDueTotal = summary.due;
      monthlyDueCurrent = summary.due;
      monthlyDuePrevious = 0;
    }

    // Cumulative due up to today can never exceed the whole-course balance.
    const dueTillNow = Math.max(0, Math.min(summary.due, monthlyDuePrevious + monthlyDueCurrent));

    out.set(id, {
      totalFees: summary.courseFeeTotal,
      totalPaid: summary.coursePaid,
      totalDueFees: summary.due,
      monthlyInstallment,
      monthlyFeesDue: monthlyDueCurrent,
      previousDue: monthlyDuePrevious,
      dueTillNow,
      totalFee: summary.courseFeeTotal,
      paid: summary.coursePaid,
      due: summary.due,
      monthlyDuePrevious,
      monthlyDueCurrent,
      monthlyDueTotal,
      feeStatus: summary.feeStatus,
    });
  }
  return out;
}
