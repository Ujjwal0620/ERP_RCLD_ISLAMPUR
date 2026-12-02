import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { endOfIstDayExclusive, istDateKey, startOfIstDay } from "@/lib/ist-date";
import { normalizeFeePayment } from "@/lib/fees/fee-ledger";
import {
  buildDashboardWorkbook,
  exportFileName,
  type AdmissionExportRow,
  type DashboardExportType,
  type PaymentExportRow,
} from "@/lib/export/dashboard-export";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EXPORT_TYPES = ["admissions", "payments", "both"] as const;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function isDateKey(value: string | null): value is string {
  return !!value && DATE_KEY.test(value);
}

function resolveRange(url: URL): { from: string; to: string; start: Date; end: Date } {
  const today = istDateKey(new Date());
  const rawFrom = url.searchParams.get("from");
  const rawTo = url.searchParams.get("to");
  const rawStart = isDateKey(rawFrom) ? rawFrom : isDateKey(rawTo) ? (rawTo as string) : today;
  const rawEnd = isDateKey(rawTo) ? rawTo : rawStart;
  const from = rawStart > rawEnd ? rawEnd : rawStart;
  const to = rawStart > rawEnd ? rawStart : rawEnd;
  const start = startOfIstDay(from) ?? new Date();
  let end = endOfIstDayExclusive(to);
  if (!end || end <= start) end = new Date(start.getTime() + 86400000);
  return { from, to, start, end };
}

function text(value: unknown): string {
  return value === undefined || value === null ? "" : String(value).trim();
}

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    await connectToDatabase();

    const url = new URL(request.url);
    const requested = url.searchParams.get("type") || "both";
    const type: DashboardExportType = (EXPORT_TYPES as readonly string[]).includes(requested)
      ? (requested as DashboardExportType)
      : "both";
    const { from, to, start, end } = resolveRange(url);

    const needsAdmissions = type === "admissions" || type === "both";
    const needsPayments = type === "payments" || type === "both";

    const [students, payments] = await Promise.all([
      needsAdmissions
        ? Student.find({
            $or: [
              { admissionDate: { $gte: start, $lt: end } },
              { dateOfAdmission: { $gte: start, $lt: end } },
            ],
          })
            .sort({ admissionDate: 1, dateOfAdmission: 1, stCode: 1 })
            .limit(20000)
            .select(
              "stCode cleanName fullName studentName applicantName rawName sex gender fatherName fatherOrHusbandName primaryPhone studentMobile mobileNumber phone phoneNumbers phones course courseName currentCourse formNo formNumber registrationNoHo registrationNoAec enrollmentNo admissionDate dateOfAdmission",
            )
            .lean()
        : Promise.resolve([]),
      needsPayments
        ? FeePayment.find({
            $or: [
              { paymentDate: { $gte: start, $lt: end } },
              { paymentDateKey: { $gte: from, $lte: to } },
            ],
          })
            .sort({ paymentDate: 1, normalizedMrNo: 1, mrNo: 1 })
            .limit(20000)
            .lean()
        : Promise.resolve([]),
    ]);

    if (needsAdmissions && !students.length && needsPayments && !payments.length) {
      return NextResponse.json({ ok: false, error: "NO_RECORDS", from, to }, { status: 404 });
    }

    const admissionRows: AdmissionExportRow[] = students.map((student) => ({
      stCode: text(student.stCode),
      name: text(
        student.cleanName || student.fullName || student.studentName || student.applicantName || student.rawName,
      ),
      sex: text(student.sex || student.gender),
      father: text(student.fatherName || student.fatherOrHusbandName),
      phone: text(
        student.primaryPhone ||
          student.studentMobile ||
          student.mobileNumber ||
          student.phone ||
          (Array.isArray(student.phoneNumbers) ? student.phoneNumbers[0] : "") ||
          (Array.isArray(student.phones) ? student.phones[0] : ""),
      ),
      course: text(student.course || student.courseName || student.currentCourse),
      regNo: text(
        student.registrationNoHo ||
          student.registrationNoAec ||
          student.formNo ||
          student.formNumber ||
          student.enrollmentNo ||
          student.stCode,
      ),
    }));

    // Payment rows carry a denormalised name/course; backfill from the student
    // record when the import left them empty so no column exports blank.
    const missing = payments
      .filter((payment) => !text(payment.studentNameClean || payment.rawStudentName) || !text(payment.course))
      .map((payment) => text(payment.stCode))
      .filter(Boolean);
    const studentProfiles = missing.length
      ? await Student.find({ $or: [{ stCode: { $in: missing } }, { currentStCode: { $in: missing } }] })
          .select("stCode currentStCode cleanName fullName studentName applicantName rawName course courseName currentCourse")
          .lean()
      : [];
    const profileByCode = new Map<string, (typeof studentProfiles)[number]>();
    for (const profile of studentProfiles) {
      for (const code of [profile.stCode, profile.currentStCode]) {
        const key = text(code);
        if (key && !profileByCode.has(key)) profileByCode.set(key, profile);
      }
    }

    const paymentRows: PaymentExportRow[] = payments.map((payment) => {
      const normalized = normalizeFeePayment(payment as never, { legacyFallback: "installment" });
      const otherFees: Record<string, number> = {
        registrationFee: normalized.otherFees.registrationFee,
        labCharge: normalized.otherFees.labCharge,
        lateFine: normalized.otherFees.lateFine,
        idCard: normalized.otherFees.idCard,
        examFee: normalized.otherFees.examFee,
        kits: normalized.otherFees.kits,
        certificateCorrection: normalized.otherFees.certificateCorrection,
        legacyOther: normalized.otherFees.legacyOther,
      };
      const profile = profileByCode.get(text(payment.stCode));
      const admissionFee = normalized.admissionFee;
      const installmentFee = normalized.installmentFee;
      const othersTotal = Object.values(otherFees).reduce((sum, amount) => sum + amount, 0);
      // Legacy receipts whose stored amountPaid is larger than the decomposed
      // heads keep the difference in Other, so Total always reconciles and no
      // collected money silently disappears from the grand total.
      const headTotal = Math.round((admissionFee + installmentFee + othersTotal) * 100) / 100;
      if (normalized.amountPaid > headTotal + 0.5) {
        otherFees.legacyOther = Math.round((otherFees.legacyOther + normalized.amountPaid - headTotal) * 100) / 100;
      }
      return {
        stCode: text(payment.stCode),
        name: text(
          payment.studentNameClean ||
            payment.rawStudentName ||
            profile?.cleanName ||
            profile?.fullName ||
            profile?.studentName ||
            profile?.applicantName ||
            profile?.rawName,
        ),
        course: text(payment.course || profile?.course || profile?.courseName || profile?.currentCourse),
        mrNo: text(payment.mrNo),
        paymentDateKey: text(normalized.paymentDateKey || istDateKey(payment.paymentDate)),
        paymentMode: normalized.paymentMode === "UNKNOWN" ? "" : normalized.paymentMode,
        admissionFee,
        installmentFee,
        otherFees,
        total: Math.round(
          (admissionFee + installmentFee + Object.values(otherFees).reduce((sum, amount) => sum + amount, 0)) *
            100,
        ) / 100,
      };
    });

    const workbook = buildDashboardWorkbook({
      type,
      range: { from, to },
      admissions: admissionRows,
      payments: paymentRows,
    });
    const buffer = await workbook.xlsx.writeBuffer();
    const filename = exportFileName(type, { from, to });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Record-Count": String(
          (needsAdmissions ? admissionRows.length : 0) + (needsPayments ? paymentRows.length : 0),
        ),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "EXPORT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
