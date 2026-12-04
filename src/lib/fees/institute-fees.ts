import { istDateKey } from "@/lib/ist-date";
import { OTHER_FEE_HEADS, type OtherFeeKey, type LateFineWaiver } from "@/lib/fees/fee-ledger";
import { buildStudentFeeLedger, type LedgerCharge, type LedgerPayment } from "@/lib/fees/student-fee-ledger";
import { normalizeFeeStCode } from "@/lib/fees/student-fee-summary";
import { resolveCourseFee } from "@/lib/student-import/course-fee-rules";
import Course from "@/models/Course";
import FeeCharge from "@/models/FeeCharge";
import FeePayment from "@/models/FeePayment";
import FeeSettings from "@/models/FeeSettings";
import FeeWaiver from "@/models/FeeWaiver";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";

export type InstituteCollection = {
  admissionFee: number;
  installmentFee: number;
  mainFeeTotal: number;
  others: Record<OtherFeeKey, number>;
  othersTotal: number;
  cash: number;
  online: number;
  unknownMode: number;
  total: number;
  receipts: number;
};

export type InstituteDues = {
  courseFeeDue: number;
  lateFineDue: number;
  labChargeDue: number;
  otherChargesDue: number;
  totalDue: number;
  lateFineStudents: number;
  studentsWithDues: number;
};

export type InstituteDueRow = {
  stCode: string;
  name: string;
  course: string;
  phone: string;
  courseFeeDue: number;
  lateFineDue: number;
  lateFineMonths: number;
  labChargeDue: number;
  otherChargesDue: number;
  totalDue: number;
};

export type InstituteFeeSnapshot = {
  asOf: string;
  settings: { lateFineAmountPerMonth: number; lateFineCutoffDay: number };
  collection: InstituteCollection;
  dues: InstituteDues;
  dueRows: InstituteDueRow[];
};

export type DueFilter = "all" | "latefine" | "labcharge" | "course" | "other";

/**
 * Whole-institute financial snapshot. Collection figures come from the stored
 * receipts (legacy `amtPaid` is treated as Main Course Fee), while dues are
 * re-derived per student through the same ledger used on the profile page.
 * Nothing is written to the database.
 */
export async function loadInstituteFeeSnapshot(options?: {
  asOf?: unknown;
  includeRows?: boolean;
  limitStudents?: number;
}): Promise<InstituteFeeSnapshot> {
  const asOf = istDateKey(options?.asOf ?? new Date());
  const [settings, students, payments, charges, waivers, plans, courses] = await Promise.all([
    FeeSettings.findOne({ key: "default" }).lean(),
    Student.find({ stCode: { $ne: "" } })
      .select("_id stCode normalizedStCode studentNumber cleanName fullName course courseName admissionDate dateOfAdmission totalFee fee status primaryPhone studentMobile")
      .limit(options?.limitStudents ?? 20000)
      .lean(),
    FeePayment.find({})
      .select("_id stCode normalizedStCode studentId studentNameClean rawStudentName course amountPaid amtPaid totalAmount admissionFee installmentFee mainFeeTotal otherFees otherFeesTotal lateFinePaid breakup items paymentDate paymentDateKey paymentMode paymentMethod source mrNo note referenceNumber lateFineMonthsPaid")
      .limit(200000)
      .lean(),
    FeeCharge.find({}).lean(),
    FeeWaiver.find({}).lean(),
    StudentFee.find({}).select("stCode courseFeeTotal discount admissionFee registrationFee idCardFee").lean(),
    Course.find({}).select("code totalFeePaise").lean(),
  ]);

  const lateFineAmountPerMonth = Number(settings?.lateFineAmountPerMonth ?? 50);
  const lateFineCutoffDay = Number(settings?.lateFineCutoffDay ?? 10);

  const masterByCourse = new Map<string, number>();
  for (const course of courses) {
    if (course.totalFeePaise == null) continue;
    masterByCourse.set(String(course.code ?? "").toUpperCase(), Number(course.totalFeePaise) / 100);
  }
  const planByCode = new Map(plans.map((plan) => [normalizeFeeStCode(plan.stCode), plan]));
  const paymentsByStudent = new Map<string, LedgerPayment[]>();
  const paymentsByCode = new Map<string, LedgerPayment[]>();
  for (const payment of payments) {
    const key = String(payment.studentId ?? "");
    if (key && key !== "null") {
      const list = paymentsByStudent.get(key) ?? [];
      list.push(payment as LedgerPayment);
      paymentsByStudent.set(key, list);
    } else {
      const code = normalizeFeeStCode(payment.normalizedStCode || payment.stCode);
      if (!code) continue;
      const list = paymentsByCode.get(code) ?? [];
      list.push(payment as LedgerPayment);
      paymentsByCode.set(code, list);
    }
  }
  const chargesByStudent = new Map<string, LedgerCharge[]>();
  for (const charge of charges) {
    const key = String(charge.studentId ?? "");
    const list = chargesByStudent.get(key) ?? [];
    list.push(charge as LedgerCharge);
    chargesByStudent.set(key, list);
  }
  const waiversByStudent = new Map<string, LateFineWaiver[]>();
  for (const waiver of waivers) {
    const key = String(waiver.studentId ?? "");
    const list = waiversByStudent.get(key) ?? [];
    list.push({ monthKey: waiver.monthKey, amount: waiver.amount, reason: waiver.reason });
    waiversByStudent.set(key, list);
  }

  const collection: InstituteCollection = {
    admissionFee: 0,
    installmentFee: 0,
    mainFeeTotal: 0,
    others: {
      registrationFee: 0,
      labCharge: 0,
      lateFine: 0,
      idCard: 0,
      examFee: 0,
      kits: 0,
      certificateCorrection: 0,
    },
    othersTotal: 0,
    cash: 0,
    online: 0,
    unknownMode: 0,
    total: 0,
    receipts: 0,
  };

  const dueRows: InstituteDueRow[] = [];
  const dues: InstituteDues = {
    courseFeeDue: 0,
    lateFineDue: 0,
    labChargeDue: 0,
    otherChargesDue: 0,
    totalDue: 0,
    lateFineStudents: 0,
    studentsWithDues: 0,
  };

  for (const student of students) {
    const stCode = normalizeFeeStCode(student.stCode || student.normalizedStCode || student.studentNumber);
    const course = String(student.course || student.courseName || "");
    const studentPayments =
      paymentsByStudent.get(String(student._id)) ?? paymentsByCode.get(stCode) ?? [];
    const plan = planByCode.get(stCode) ?? null;
    const rule = resolveCourseFee(course, masterByCourse.get(course.toUpperCase()) ?? null);
    const courseFeeTotal =
      Number(plan?.courseFeeTotal ?? 0) || Number(student.totalFee ?? student.fee ?? 0) || rule.totalFee;

    const ledger = buildStudentFeeLedger({
      courseFeeTotal,
      discount: plan?.discount ?? 0,
      admissionDate: student.admissionDate ?? student.dateOfAdmission ?? null,
      status: student.status ?? "",
      payments: studentPayments,
      charges: chargesByStudent.get(String(student._id)) ?? [],
      waivers: waiversByStudent.get(String(student._id)) ?? [],
      planAssessed: {
        registrationFee: plan?.registrationFee ?? 0,
        idCard: plan?.idCardFee ?? 0,
      },
      settings: { lateFineAmountPerMonth, lateFineCutoffDay },
      asOf,
    });

    for (const receipt of ledger.receipts) {
      collection.admissionFee += receipt.admissionFee;
      collection.installmentFee += receipt.installmentFee;
      collection.mainFeeTotal += receipt.mainFeeTotal;
      for (const head of OTHER_FEE_HEADS) collection.others[head.key] += receipt.otherFees[head.key];
      collection.othersTotal += receipt.otherFeesTotal;
      collection.total += receipt.total;
      collection.receipts += 1;
      if (receipt.paymentMode === "CASH") collection.cash += receipt.total;
      else if (receipt.paymentMode === "ONLINE") collection.online += receipt.total;
      else collection.unknownMode += receipt.total;
    }

    dues.courseFeeDue += ledger.course.due;
    dues.lateFineDue += ledger.lateFine.totalDue;
    const lab = ledger.others.find((head) => head.key === "labCharge");
    dues.labChargeDue += lab?.due ?? 0;
    const otherHeads = ledger.others
      .filter((head) => head.key !== "labCharge" && head.key !== "lateFine")
      .reduce((sum, head) => sum + head.due, 0);
    dues.otherChargesDue += otherHeads;
    dues.totalDue += ledger.course.due + ledger.othersTotals.due;
    if (ledger.lateFine.totalDue > 0) dues.lateFineStudents += 1;
    if (ledger.course.due + ledger.othersTotals.due > 0) {
      dues.studentsWithDues += 1;
      if (options?.includeRows !== false) {
        dueRows.push({
          stCode,
          name: String(student.cleanName || student.fullName || student.studentName || ""),
          course,
          phone: String(student.primaryPhone || student.studentMobile || ""),
          courseFeeDue: ledger.course.due,
          lateFineDue: ledger.lateFine.totalDue,
          lateFineMonths: ledger.lateFine.unpaidMonths,
          labChargeDue: lab?.due ?? 0,
          otherChargesDue: otherHeads,
          totalDue: ledger.course.due + ledger.othersTotals.due,
        });
      }
    }
  }

  const round = (value: number) => Math.round(value * 100) / 100;
  collection.admissionFee = round(collection.admissionFee);
  collection.installmentFee = round(collection.installmentFee);
  collection.mainFeeTotal = round(collection.mainFeeTotal);
  for (const head of OTHER_FEE_HEADS) collection.others[head.key] = round(collection.others[head.key]);
  collection.othersTotal = round(collection.othersTotal);
  collection.cash = round(collection.cash);
  collection.online = round(collection.online);
  collection.unknownMode = round(collection.unknownMode);
  collection.total = round(collection.total);
  dues.courseFeeDue = round(dues.courseFeeDue);
  dues.lateFineDue = round(dues.lateFineDue);
  dues.labChargeDue = round(dues.labChargeDue);
  dues.otherChargesDue = round(dues.otherChargesDue);
  dues.totalDue = round(dues.totalDue);

  dueRows.sort((a, b) => b.totalDue - a.totalDue);

  return {
    asOf,
    settings: { lateFineAmountPerMonth, lateFineCutoffDay },
    collection,
    dues,
    dueRows,
  };
}

export function filterDueRows(rows: InstituteDueRow[], filter: DueFilter): InstituteDueRow[] {
  if (filter === "latefine") return rows.filter((row) => row.lateFineDue > 0);
  if (filter === "labcharge") return rows.filter((row) => row.labChargeDue > 0);
  if (filter === "course") return rows.filter((row) => row.courseFeeDue > 0);
  if (filter === "other") return rows.filter((row) => row.otherChargesDue > 0);
  return rows;
}
