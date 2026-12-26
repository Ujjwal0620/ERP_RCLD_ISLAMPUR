import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { normalizeStudentRecord, toIdCardStudent } from "@/lib/id-card-data";
import { studentPhotoUrl } from "@/lib/student-photo";
import {
  ageFromDob,
  formatDate,
  formatINR,
} from "@/lib/format";
import { firstStCode, normalizeStCode } from "@/lib/import/canonical";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
import FeePayment from "@/models/FeePayment";
import { GraduationCap, Wallet, Fingerprint, ArrowLeft } from "lucide-react";
import IdCardModalButton from "@/components/id-card/IdCardModalButton";
import StudentProfileHero from "@/components/students/profile/StudentProfileHero";
import StudentPersonalDetails from "@/components/students/profile/StudentPersonalDetails";
import StudentContactHistory from "@/components/students/profile/StudentContactHistory";
import StudentMovementHistory from "@/components/students/profile/StudentMovementHistory";
import StudentTransitionPanel from "@/components/students/profile/StudentTransitionPanel";
import FeeLedgerClient, {
  type LedgerRow,
} from "@/components/students/FeeLedgerClient";
import FeeReceiptWorkspace from "@/components/students/FeeReceiptWorkspace";
import StudentFeeLedgerPanel from "@/components/students/StudentFeeLedgerPanel";
import StudentFeePlanEditor from "@/components/students/StudentFeePlanEditor";
import PrintButton from "@/components/PrintButton";
import { buildStudentFeeSummary } from "@/lib/fees/student-fee-summary";
import { buildStudentFeeLedger } from "@/lib/fees/student-fee-ledger";
import { normalizeFeePayment } from "@/lib/fees/fee-ledger";
import {
  DEFAULT_FEE_CONFIG,
  buildMonthlyPaymentStatus,
  calculateCourseFeeSummary,
  computeMonthlyKPIs,
  lateFineLedgerSection,
} from "@/lib/feeCalculations";
import StudentPaymentStatusTable from "@/components/students/StudentPaymentStatusTable";
import FeeCharge from "@/models/FeeCharge";
import FeeWaiver from "@/models/FeeWaiver";
import FeeSettings from "@/models/FeeSettings";
import { resolveCourseFee } from "@/lib/student-import/course-fee-rules";
import StudentFee from "@/models/StudentFee";
import Course from "@/models/Course";
import {
  StudentRegistrationFormPrintButton,
  type RegistrationPrintStudent,
} from "@/components/students/StudentRegistrationFormPrint";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
};

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Profile URLs arrive as either a Mongo _id (rows without a stCode) or a registration
// code (stCode / normalizedStCode / studentNumber / identifier). Resolve all of them so
// a valid student never falls through to a 404 page.
async function findStudentForProfile(id: string) {
  const code = normalizeStCode(id);
  const clauses: Record<string, unknown>[] = [];
  if (code) {
    clauses.push(
      { stCode: code },
      { normalizedStCode: code },
      { studentNumber: code },
    );
  }
  if (mongoose.isValidObjectId(id)) clauses.push({ _id: id });
  const pattern = code ? new RegExp(`^${escapeRegex(code)}$`, "i") : null;

  // Resolve the four lookup strategies together instead of in a waterfall.
  // The exact code/id hit is still preferred, but a remote database now pays
  // one round trip instead of up to four.
  const [direct, caseInsensitive, identifier, byNumericCode] = await Promise.all([
    clauses.length ? Student.findOne({ $or: clauses }).lean() : Promise.resolve(null),
    pattern
      ? Student.findOne({
          $or: [
            { stCode: pattern },
            { normalizedStCode: pattern },
            { studentNumber: pattern },
          ],
        }).lean()
      : Promise.resolve(null),
    pattern ? StudentIdentifier.findOne({ code: pattern }).lean() : Promise.resolve(null),
    code && /^\d+$/.test(code)
      ? Student.findOne({ stCodeNumeric: Number(code) }).lean()
      : Promise.resolve(null),
  ]);
  if (direct) return direct;
  if (caseInsensitive) return caseInsensitive;
  if (identifier?.studentId) {
    const byIdentifier = await Student.findById(identifier.studentId).lean();
    if (byIdentifier) return byIdentifier;
  }
  return byNumericCode ?? null;
}

export default async function StudentProfilePage({
  params,
  searchParams,
}: Params) {
  try {
    await requirePermission("students.read");
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED")
      redirect("/login");
    return (
      <div className="notice-panel">
        <b>Access restricted</b>
        <p>You do not have permission to view student profiles.</p>
      </div>
    );
  }
  const { id } = await params;
  const tab = ["overview", "fees", "documents"].includes(
    (await searchParams).tab || "",
  )
    ? (await searchParams).tab!
    : "overview";
  await connectToDatabase();

  const raw = await findStudentForProfile(id);
  if (!raw) notFound();

  const studentId = String(raw._id);
  const resolvedCode =
    firstStCode(
      raw.stCode,
      raw.normalizedStCode,
      raw.studentNumber,
      raw.regnNo,
    ) || id;
  const student = normalizeStudentRecord(raw as Record<string, unknown>);
  const printStudent = JSON.parse(
    JSON.stringify(raw),
  ) as RegistrationPrintStudent;
  const [
    identifiers,
    enrollments,
    feePayments,
    legacyPayments,
    feePlan,
    courseMaster,
    feeSettings,
    feeCharges,
    feeWaivers,
  ] = await Promise.all([
    StudentIdentifier.find({ studentId: raw._id })
      .sort({ isPrimary: -1, createdAt: 1 })
      .lean(),
    Enrollment.find({ studentId: raw._id }).sort({ createdAt: -1 }).lean(),
    FeePayment.find({
      $or: [
        { stCode: resolvedCode },
        { normalizedStCode: resolvedCode },
        { studentId: raw._id },
      ],
    })
      .sort({ paymentDate: -1 })
      .lean(),
    FeeLedgerEntry.find({ studentId: raw._id })
      .sort({ paidAt: -1 })
      .limit(50)
      .lean(),
    StudentFee.findOne({ stCode: resolvedCode }).lean(),
    Course.findOne({
      code: String(raw.course || raw.courseName || "").toUpperCase(),
    })
      .select(
        "totalFeePaise durationMonths installmentAmountPaise labChargePaise registrationFeePaise",
      )
      .lean(),
    FeeSettings.findOne({ key: "default" }).lean(),
    FeeCharge.find({ studentId: raw._id }).sort({ createdAt: 1 }).lean(),
    FeeWaiver.find({ studentId: raw._id }).sort({ monthKey: 1 }).lean(),
  ]);

  const legacyTotal = legacyPayments.reduce(
    (sum, entry) =>
      sum +
      (entry.kind === "PAYMENT"
        ? entry.amountPaise
        : entry.kind === "REFUND" || entry.kind === "REVERSAL"
          ? -entry.amountPaise
          : 0),
    0,
  );
  const profilePhones = [
    ...(Array.isArray(raw.phones) ? raw.phones : []),
    ...(Array.isArray(raw.phoneNumbers) ? raw.phoneNumbers : []),
    raw.primaryPhone,
    raw.mobileNumber,
    raw.studentMobile,
    raw.phone,
    raw.guardianContactNumber,
  ]
    .map((phone) => String(phone ?? "").trim())
    .filter((phone, index, all) => Boolean(phone) && all.indexOf(phone) === index);
  const admDate = raw.admissionDate ?? raw.dateOfAdmission ?? null;
  const courseValue = String(raw.course || raw.courseName || "");
  const masterTotal =
    courseMaster?.totalFeePaise != null
      ? Number(courseMaster.totalFeePaise) / 100
      : null;
  const feeSummary = buildStudentFeeSummary({
    student: {
      course: courseValue,
      totalFee: Number(raw.totalFee ?? raw.fee ?? 0),
      totalFeePaid: Number(raw.totalFeesPaid ?? 0),
      dueAmount: Number(raw.dueAmount ?? 0),
    },
    plan: feePlan
      ? {
          courseFeeTotal: feePlan.courseFeeTotal,
          discount: feePlan.discount,
          admissionFee: feePlan.admissionFee,
          registrationFee: feePlan.registrationFee,
          idCardFee: feePlan.idCardFee,
        }
      : null,
    importedPayments: feePayments as never,
    manualPayments: (feePlan?.payments ?? []) as never,
    masterTotal,
    stCode: resolvedCode,
  });
  const ledger: LedgerRow[] = feeSummary.receipts.map((receipt) => ({
    id: receipt.id,
    feePaymentId: receipt.feePaymentId || "",
    planPaymentId: receipt.planPaymentId || "",
    mrNo: receipt.mrNo,
    paymentDate: receipt.paymentDate ?? "",
    amountPaid: receipt.amount,
    course: receipt.course || courseValue,
    source: receipt.source === "MANUAL" ? "Manual" : "Excel Import",
    admissionFee: receipt.admissionFeePaid,
    installmentFee: receipt.installmentFeePaid,
    otherFees: {
      registrationFee: receipt.otherFees.registrationFee,
      labCharge: receipt.otherFees.labCharge,
      lateFine: receipt.otherFees.lateFine,
      idCard: receipt.otherFees.idCard,
      examFee: receipt.otherFees.examFee,
      kits: receipt.otherFees.kits,
      certificateCorrection: receipt.otherFees.certificateCorrection,
    },
    otherFeesTotal: receipt.otherFeesTotal,
    breakup: {
      admissionFee: receipt.admissionFeePaid,
      installment: receipt.installmentFeePaid,
      registrationFee: receipt.otherFees.registrationFee,
      idCardFee: receipt.otherFees.idCard,
      labCharge: receipt.otherFees.labCharge,
      lateFine: receipt.otherFees.lateFine,
      examFee: receipt.otherFees.examFee,
      kits: receipt.otherFees.kits,
      certificateCorrection: receipt.otherFees.certificateCorrection,
      other: receipt.otherFees.legacyOther,
    },
    installmentMonth: receipt.installmentMonth,
    paymentMode:
      receipt.paymentMode === "UNKNOWN" ? "" : receipt.paymentMode,
    referenceNumber: receipt.referenceNumber,
    transactionId: receipt.referenceNumber,
    note: receipt.note,
  }));
  // Cached totals can lag behind the ledger after a direct database edit. Use
  // the freshly computed ledger for this render only. A page view must never
  // write to the database (see AGENTS.md data-safety rules); the fee mutation
  // routes re-synchronise the cached totals.
  if (
    feeSummary.receipts.length !== Number(raw.feePaymentsCount ?? 0) ||
    Math.abs(feeSummary.totalCollected - Number(raw.totalFeesPaid ?? 0)) > 0.5 ||
    Math.abs(feeSummary.due - Number(raw.dueAmount ?? 0)) > 0.5
  ) {
    raw.totalFeesPaid = feeSummary.totalCollected;
    raw.totalPaid = feeSummary.totalCollected;
    raw.dueAmount = feeSummary.due;
    raw.feePaymentsCount = feeSummary.receipts.length;
    raw.hasFeesMapped = feeSummary.receipts.length > 0;
    raw.feeStatus = feeSummary.feeStatus;
  }
  const feeRule = resolveCourseFee(courseValue, masterTotal);

  const monthlyConfig = {
    lateFinePerMonth: Number(
      feeSettings?.lateFineAmountPerMonth ??
        DEFAULT_FEE_CONFIG.lateFinePerMonth,
    ),
    fineStartDay: Number(
      feeSettings?.lateFineCutoffDay ?? DEFAULT_FEE_CONFIG.fineStartDay,
    ),
    monthlyInstallment:
      Number(courseMaster?.installmentAmountPaise ?? 0) / 100 ||
      Number(feePlan?.installmentAmount ?? 0) ||
      DEFAULT_FEE_CONFIG.monthlyInstallment,
    monthlyLabCharge:
      Number(courseMaster?.labChargePaise ?? 0) / 100 ||
      DEFAULT_FEE_CONFIG.monthlyLabCharge,
  };
  const courseDurationMonths =
    Number(courseMaster?.durationMonths ?? 0) ||
    Number(feePlan?.installmentCount ?? 0) ||
    12;
  const explicitPaidMonths = new Set<string>();
  let legacyInstallmentPaid = 0;
  let lateFinePaidFromReceipts = 0;
  for (const payment of feePayments) {
    const normalized = normalizeFeePayment(payment as never, {
      legacyFallback: String(payment.source ?? "")
        .toUpperCase()
        .includes("IMPORT")
        ? "installment"
        : "other",
    });
    lateFinePaidFromReceipts += normalized.lateFinePaid;
    const months = Array.isArray(payment.paidMonths)
      ? payment.paidMonths.filter((month): month is string =>
          /^\d{4}-\d{2}$/.test(String(month)),
        )
      : [];
    if (months.length) {
      for (const month of months) explicitPaidMonths.add(month);
    } else {
      legacyInstallmentPaid += normalized.installmentFee;
    }
  }
  const monthlyPaidMonths = Array.from(explicitPaidMonths);
  // Legacy receipts have no month keys. Allocate their recorded installment
  // money FIFO across months that are not explicitly paid so historical
  // students still see sensible progress without double-crediting.
  if (legacyInstallmentPaid > 0 && monthlyConfig.monthlyInstallment > 0) {
    let remaining = legacyInstallmentPaid;
    const scheduleRows = buildMonthlyPaymentStatus({
      admissionDate: admDate,
      courseDurationMonths,
      paidMonths: monthlyPaidMonths,
      evaluationDate: new Date(),
      config: monthlyConfig,
    });
    for (const row of scheduleRows) {
      if (row.isPaid) continue;
      if (remaining + 0.5 < monthlyConfig.monthlyInstallment) break;
      monthlyPaidMonths.push(row.monthKey);
      remaining -= monthlyConfig.monthlyInstallment;
    }
  }
  const monthlyRows = buildMonthlyPaymentStatus({
    admissionDate: admDate,
    courseDurationMonths,
    paidMonths: monthlyPaidMonths,
    evaluationDate: new Date(),
    config: monthlyConfig,
    lateFinePaid: lateFinePaidFromReceipts,
  });
  const monthlyKpis = computeMonthlyKPIs(monthlyRows);
  const lateFineSection = lateFineLedgerSection(
    monthlyRows,
    monthlyKpis,
    feeWaivers.reduce((sum, waiver) => sum + Number(waiver.amount ?? 0), 0),
  );
  const studentLedger = buildStudentFeeLedger({
    courseFeeTotal: feeSummary.courseFeeTotal || feeRule.totalFee,
    discount: feePlan?.discount ?? 0,
    admissionDate: admDate,
    status: raw.status ?? "",
    payments: feePayments as never,
    waivers: feeWaivers.map((waiver) => ({
      monthKey: waiver.monthKey,
      amount: waiver.amount,
      reason: waiver.reason,
    })),
    charges: feeCharges.map((charge) => ({
      head: charge.head,
      amount: charge.amount,
      waived: charge.waived,
      note: charge.note,
    })),
    planAssessed: {
      registrationFee: feePlan?.registrationFee ?? 0,
      idCard: feePlan?.idCardFee ?? 0,
    },
    settings: feeSettings,
    lateFineSection,
  });
  const courseFeeSummary = calculateCourseFeeSummary({
    totalCourseFee: studentLedger.course.payable,
    totalCourseFeePaid: studentLedger.course.paid,
  });

  const photoUrl = student.photoUrl;
  const printPhotoUrl = studentPhotoUrl(
    student as Record<string, unknown>,
    identifiers[0]?.code || resolvedCode,
  );
  const cardStudent = toIdCardStudent(
    raw as Record<string, unknown>,
    identifiers[0],
    enrollments[0],
  );
  const missingFields = Array.isArray(raw.missingFields)
    ? (raw.missingFields as string[])
    : [];
  const dataIssues = Array.isArray(raw.dataIssues)
    ? (raw.dataIssues as string[])
    : [];
  const profileUrl = (nextTab: string) =>
    `/dashboard/students/${encodeURIComponent(resolvedCode)}?tab=${nextTab}`;

  return (
    <section className="student-profile-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">STUDENT 360 / PROFILE</span>
          <h1>
            {String(raw.cleanName || student.fullName || "Name not recorded")}
          </h1>
          <p>
            Registration number{" "}
            <span className="code-badge">{resolvedCode}</span> ·{" "}
            {String(raw.course || raw.courseName || " Course not recorded")}
          </p>
        </div>
        <div className="student-actions">
          <IdCardModalButton
            student={cardStudent}
            label="Generate / Print ID Card"
            className="date-chip profile-back"
          />
          <Link
            className="date-chip profile-back"
            href={`/dashboard/students/${studentId}/id-card`}
          >
            ID Card Studio
          </Link>
          <StudentRegistrationFormPrintButton
            student={printStudent}
            enrollment={
              enrollments[0] ? JSON.parse(JSON.stringify(enrollments[0])) : null
            }
            identifierCode={identifiers[0]?.code || resolvedCode}
            photoUrl={printPhotoUrl}
          />
          <Link
            className="date-chip profile-back"
            href={`/dashboard/students/${studentId}/edit`}
          >
            Edit Profile
          </Link>
          <PrintButton label="Print Fee Statement" />
          <Link className="date-chip profile-back" href="/dashboard/students">
            <ArrowLeft size={14} /> Back to students
          </Link>
        </div>
      </div>

      <StudentProfileHero
        studentId={studentId}
        student={JSON.parse(JSON.stringify(raw)) as Record<string, unknown>}
        enrollment={
          enrollments[0] ? JSON.parse(JSON.stringify(enrollments[0])) : null
        }
        identifierCode={identifiers[0]?.code || resolvedCode}
        photoUrl={photoUrl}
        photoVersion={Number(raw.photoVersion) || 0}
      />

      <div className="kpi-strip kpi-strip-5">
        <div>
          <span>Total Course Fee</span>
          <strong className="tabular-nums">
            {formatINR(courseFeeSummary.totalCourseFee)}
          </strong>
          <small>Configured course fee</small>
        </div>
        <div>
          <span>Total Course Fee Paid</span>
          <strong className="tabular-nums">
            {formatINR(courseFeeSummary.totalCourseFeePaid)}
          </strong>
          <small>Admission + Installments</small>
        </div>
        <div>
          <span>Total Course Fee Due</span>
          <strong
            className={`tabular-nums ${courseFeeSummary.totalCourseFeeDue > 0 ? "fee-due-amount" : ""}`}
          >
            {formatINR(courseFeeSummary.totalCourseFeeDue)}
          </strong>
          <small>Others fee never reduces this</small>
        </div>
        <div>
          <span>Late Fine Due</span>
          <strong
            className={`tabular-nums ${monthlyKpis.totalLateFineDue > 0 ? "fee-due-amount" : ""}`}
          >
            {formatINR(monthlyKpis.totalLateFineDue)}
          </strong>
          <small>
            {monthlyKpis.unpaidMonthCount} unpaid month
            {monthlyKpis.unpaidMonthCount === 1 ? "" : "s"}
          </small>
        </div>
        <div>
          <span>Paid Late Fine</span>
          <strong className="tabular-nums">
            {formatINR(monthlyKpis.totalLateFinePaid)}
          </strong>
          <small>Settled against accrued fines</small>
        </div>
      </div>

      <div className="profile-tabs">
        <Link
          className={tab === "overview" ? "active" : ""}
          href={profileUrl("overview")}
        >
          Overview & Personal Info
        </Link>
        <Link
          className={tab === "fees" ? "active" : ""}
          href={profileUrl("fees")}
        >
          Fees Ledger ({ledger.length})
        </Link>
        <Link
          className={tab === "documents" ? "active" : ""}
          href={profileUrl("documents")}
        >
          ID Card & Documents
        </Link>
      </div>

      {tab === "overview" && (
        <>
          <div className="profile-status-row">
            <span
              className={`status-pill ${raw.isProfileComplete ? "ok" : "warn"}`}
            >
              {raw.isProfileComplete
                ? "Profile Complete"
                : "Profile Incomplete"}
            </span>
            {missingFields.length > 0 && (
              <span className="status-pill warn">
                Missing: {missingFields.join(", ")}
              </span>
            )}
            {dataIssues.length > 0 && (
              <span className="status-pill bad">
                Issues: {dataIssues.join(", ")}
              </span>
            )}
            <Link
              className="table-link"
              href={`/dashboard/students/${studentId}/edit`}
            >
              Quick edit
            </Link>
          </div>
          <div className="profile-grid two-col">
            <article className="profile-panel">
              <div className="profile-panel-title">
                <Fingerprint size={17} />
                <h3>Personal information</h3>
              </div>
              <dl className="profile-list">
                <div>
                  <dt>Father&apos;s name</dt>
                  <dd className={!raw.fatherName ? "flagged-field" : ""}>
                    {String(raw.fatherName || "Missing — click Quick edit")}
                  </dd>
                </div>
                <div>
                  <dt>Date of birth</dt>
                  <dd className={!raw.dob ? "flagged-field" : ""}>
                    {formatDate(raw.dob)}{" "}
                    {raw.dob ? `(${ageFromDob(raw.dob) ?? "—"} yrs)` : ""}
                  </dd>
                </div>
                <div>
                  <dt>Gender</dt>
                  <dd className={!raw.gender ? "flagged-field" : ""}>
                    {String(raw.gender || "Missing")}
                  </dd>
                </div>
                <div>
                  <dt>Qualification</dt>
                  <dd className={!raw.qualification ? "flagged-field" : ""}>
                    {String(raw.qualification || "Missing")}
                  </dd>
                </div>
                <div>
                  <dt>Form No</dt>
                  <dd className={!raw.formNo ? "flagged-field" : ""}>
                    {String(raw.formNo || "Missing")}
                  </dd>
                </div>
                <div>
                  <dt>Phone numbers</dt>
                  <dd className={!profilePhones.length ? "flagged-field" : ""}>
                    {profilePhones.length
                      ? profilePhones.map((phone) => (
                          <span key={String(phone)} className="phone-links">
                            <a href={`tel:${phone}`}>{String(phone)}</a>
                            <a
                              href={`https://wa.me/91${phone}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              WhatsApp
                            </a>
                          </span>
                        ))
                      : "Missing"}
                  </dd>
                </div>
                <div className="form-full">
                  <dt>Address</dt>
                  <dd className={!raw.address ? "flagged-field" : ""}>
                    {String(raw.address || "Missing")}
                  </dd>
                </div>
              </dl>
            </article>
            <article className="profile-panel">
              <div className="profile-panel-title">
                <GraduationCap size={17} />
                <h3>Registration & course</h3>
              </div>
              <ul className="profile-list">
                <li>
                  <b>{resolvedCode}</b>
                  <span>Registration No.</span>
                </li>
                <li>
                  <b>{String(raw.course || raw.courseName || "—")}</b>
                  <span>Course</span>
                </li>
                <li>
                  <b>{formatDate(admDate)}</b>
                  <span>Date of admission (D_O_A)</span>
                </li>
                {identifiers.map((item) => (
                  <li key={String(item._id)}>
                    <b>{item.code}</b>
                    <span>
                      {item.type}
                      {item.isPrimary ? " · Primary" : ""}
                    </span>
                  </li>
                ))}
                {enrollments.map((item) => (
                  <li key={String(item._id)}>
                    <b>{item.courseNameSnapshot}</b>
                    <span>
                      {item.registrationCode || "No registration code"} ·{" "}
                      {item.status}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
          <StudentPersonalDetails
            student={JSON.parse(JSON.stringify(raw)) as Record<string, unknown>}
            enrollment={
              enrollments[0] ? JSON.parse(JSON.stringify(enrollments[0])) : null
            }
          />
        </>
      )}

      {tab === "overview" && (
        <>
          <StudentTransitionPanel
            studentId={studentId}
            studentName={String(raw.cleanName || student.fullName || "Student")}
            status={String(raw.status || "")}
            currentBatchId={String(raw.batchId || (Array.isArray(raw.batchIds) ? raw.batchIds[0] : "") || "")}
            currentBatchCode={String(raw.batchCode || "")}
            currentBatchCodes={[...new Set([
              ...(Array.isArray(raw.batchCodes) ? (raw.batchCodes as unknown[]).map((code) => String(code ?? "").trim().toUpperCase()) : []),
              ...(raw.batchCode ? [String(raw.batchCode).trim().toUpperCase()] : []),
            ].filter(Boolean))]}
          />
          <div className="student-form-grid">
            <StudentContactHistory studentId={studentId} />
            <StudentMovementHistory studentId={studentId} />
          </div>
        </>
      )}

      {tab === "fees" && (
        <>
          <StudentPaymentStatusTable
            stCode={resolvedCode}
            studentName={String(raw.cleanName || student.fullName || "")}
            course={courseValue}
            initialRows={monthlyRows}
            initialKpis={monthlyKpis}
            config={monthlyConfig}
            evaluationDate={new Date().toISOString()}
            paidMonths={monthlyPaidMonths}
          />
          <StudentFeeLedgerPanel
            stCode={resolvedCode}
            initialLedger={studentLedger}
            initialCharges={feeCharges.map((charge) => ({
              id: String(charge._id),
              head: charge.head,
              amount: Number(charge.amount ?? 0),
              note: String(charge.note ?? ""),
              waived: Boolean(charge.waived),
              waiverReason: String(charge.waiverReason ?? ""),
            }))}
            initialWaivers={feeWaivers.map((waiver) => ({
              id: String(waiver._id),
              monthKey: String(waiver.monthKey),
              amount: Number(waiver.amount ?? 0),
              reason: String(waiver.reason ?? ""),
            }))}
            settings={{
              lateFineAmountPerMonth: Number(
                feeSettings?.lateFineAmountPerMonth ?? 50,
              ),
              lateFineCutoffDay: Number(feeSettings?.lateFineCutoffDay ?? 11),
            }}
          />
          <StudentFeePlanEditor
            stCode={resolvedCode}
            initial={
              feePlan
                ? {
                    courseFeeTotal: Number(feePlan.courseFeeTotal ?? 0),
                    discount: Number(feePlan.discount ?? 0),
                    admissionFee: Number(feePlan.admissionFee ?? 0),
                    registrationFee: Number(feePlan.registrationFee ?? 0),
                    idCardFee: Number(feePlan.idCardFee ?? 0),
                    installmentCount: Number(feePlan.installmentCount ?? 0),
                    installmentAmount: Number(feePlan.installmentAmount ?? 0),
                  }
                : null
            }
          />
          <FeeLedgerClient
            stCode={resolvedCode}
            payments={ledger}
            studentName={String(raw.cleanName || student.fullName || "")}
            totalFees={feeSummary.courseFeeTotal}
            dueAmount={feeSummary.due}
            courseName={String(raw.course || raw.courseName || "")}
            courseDuration={String(raw.courseDuration ?? (courseDurationMonths ? courseDurationMonths + " Months" : ""))}
          />
          <section className="profile-fee-entry">
            <FeeReceiptWorkspace
              profileMode
              initialStCode={resolvedCode}
              initialName={String(raw.cleanName || student.fullName || "")}
              initialCourse={String(raw.course || raw.courseName || "")}
              initialTotalFee={Number(raw.totalFee ?? 0)}
              initialDueAmount={Number(raw.dueAmount ?? 0)}
            />
          </section>
          {legacyPayments.length > 0 && (
            <article className="profile-panel">
              <div className="profile-panel-title">
                <Wallet size={17} />
                <h3>Legacy ledger entries</h3>
              </div>
              <div className="profile-total">
                {formatINR(legacyTotal / 100)}
                <small>{legacyPayments.length} legacy entries</small>
              </div>
              <ul className="profile-list">
                {legacyPayments.map((entry) => (
                  <li key={String(entry._id)}>
                    <b>
                      {entry.kind} · {formatINR(entry.amountPaise / 100)}
                    </b>
                    <span>
                      {formatDate(entry.paidAt)} ·{" "}
                      {entry.receiptNumber || "No receipt number"}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          )}
        </>
      )}

      {tab === "documents" && (
        <div className="profile-grid two-col">
          <article className="profile-panel">
            <div className="profile-panel-title">
              <Fingerprint size={17} />
              <h3>ID card & documents</h3>
            </div>
            <p className="empty-copy">
              Printable ID card uses the mapped profile photo and canonical
              fields.
            </p>
            <div className="student-actions">
              <IdCardModalButton
                student={cardStudent}
                label="Preview / Download ID Card"
                className="primary-action"
              />
              <Link
                className="secondary-action"
                href={`/dashboard/students/${studentId}/id-card`}
              >
                Open ID Card Studio
              </Link>
            </div>
          </article>
          <article className="profile-panel">
            <div className="profile-panel-title">
              <Wallet size={17} />
              <h3>Registration form</h3>
            </div>
            <p className="empty-copy">
              Print the complete admission registration form with the current
              profile data.
            </p>
            <StudentRegistrationFormPrintButton
              student={printStudent}
              enrollment={
                enrollments[0]
                  ? JSON.parse(JSON.stringify(enrollments[0]))
                  : null
              }
              identifierCode={identifiers[0]?.code || resolvedCode}
              photoUrl={printPhotoUrl}
            />
          </article>
        </div>
      )}
    </section>
  );
}
