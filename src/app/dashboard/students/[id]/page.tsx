import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { normalizeStudentRecord, toIdCardStudent } from "@/lib/id-card-data";
import { studentPhotoUrl } from "@/lib/student-photo";
import { ageFromDob, daysSince, formatDate, formatINR, formatNumber } from "@/lib/format";
import { normalizeStCode } from "@/lib/import/canonical";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
import FeePayment from "@/models/FeePayment";
import { GraduationCap, Wallet, Fingerprint, ArrowLeft } from "lucide-react";
import IdCardModalButton from "@/components/id-card/IdCardModalButton";
import StudentProfileHero from "@/components/students/profile/StudentProfileHero";
import StudentPersonalDetails from "@/components/students/profile/StudentPersonalDetails";
import FeeLedgerClient, { type LedgerRow } from "@/components/students/FeeLedgerClient";
import FeeReceiptWorkspace from "@/components/students/FeeReceiptWorkspace";
import StudentFeeSummaryPanel, { type StudentFeeSummaryView } from "@/components/students/StudentFeeSummaryPanel";
import StudentFeePlanEditor from "@/components/students/StudentFeePlanEditor";
import PrintButton from "@/components/PrintButton";
import { buildStudentFeeSummary } from "@/lib/fees/student-fee-summary";
import { allocatePaymentsFIFO, buildInstallments } from "@/lib/student-import/fee-allocation";
import { resolveCourseFee } from "@/lib/student-import/course-fee-rules";
import StudentFee from "@/models/StudentFee";
import Course from "@/models/Course";
import { StudentRegistrationFormPrintButton, type RegistrationPrintStudent } from "@/components/students/StudentRegistrationFormPrint";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> };

export default async function StudentProfilePage({ params, searchParams }: Params) {
  try { await requirePermission("students.read"); }
  catch (error) { if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login"); return <div className="notice-panel"><b>Access restricted</b><p>You do not have permission to view student profiles.</p></div>; }
  const { id } = await params;
  const tab = ["overview", "fees", "documents"].includes((await searchParams).tab || "") ? (await searchParams).tab! : "overview";
  await connectToDatabase();

  const stCode = normalizeStCode(id);
  const isObjectId = mongoose.isValidObjectId(id);
  const raw = stCode
    ? await Student.findOne({ $or: [{ stCode }, { normalizedStCode: stCode }, { studentNumber: stCode }] }).lean()
    : isObjectId ? await Student.findById(id).lean() : null;
  if (!raw) notFound();

  const studentId = String(raw._id);
  const resolvedCode = normalizeStCode(raw.stCode ?? raw.normalizedStCode ?? "") || id;
  const student = normalizeStudentRecord(raw as Record<string, unknown>);
  const printStudent = JSON.parse(JSON.stringify(raw)) as RegistrationPrintStudent;
  const [identifiers, enrollments, feePayments, legacyPayments, feePlan, courseMaster] = await Promise.all([
    StudentIdentifier.find({ studentId: raw._id }).sort({ isPrimary: -1, createdAt: 1 }).lean(),
    Enrollment.find({ studentId: raw._id }).sort({ createdAt: -1 }).lean(),
    FeePayment.find({ $or: [
      { stCode: normalizeStCode(raw.stCode ?? raw.normalizedStCode ?? raw.studentNumber ?? resolvedCode) },
      { normalizedStCode: normalizeStCode(raw.stCode ?? raw.normalizedStCode ?? raw.studentNumber ?? resolvedCode) },
      { studentId: raw._id }
    ] }).sort({ paymentDate: -1 }).lean(),
    FeeLedgerEntry.find({ studentId: raw._id }).sort({ paidAt: -1 }).limit(50).lean(),
    StudentFee.findOne({ stCode: resolvedCode }).lean(),
    Course.findOne({ code: String(raw.course || raw.courseName || "").toUpperCase() }).select("totalFeePaise").lean()
  ]);

  const ledger: LedgerRow[] = feePayments.map((payment) => {
    const storedBreakup = payment.breakup ? JSON.parse(JSON.stringify(payment.breakup)) as Record<string, unknown> : null;
    return {
      id: String(payment._id),
      mrNo: String(payment.mrNo ?? ""),
      paymentDate: new Date(payment.paymentDate).toISOString(),
      amountPaid: Number(payment.amountPaid ?? 0),
      course: String(payment.course ?? ""),
      source: String(payment.source ?? "").toLowerCase().includes("manual") ? "Manual" : "Excel Import",
      breakup: storedBreakup ? {
        admissionFee: Number(storedBreakup.admissionFee ?? 0),
        installment: Number(storedBreakup.installment ?? 0) + Number(storedBreakup.courseFee ?? 0),
        registrationFee: Number(storedBreakup.registrationFee ?? 0),
        idCardFee: Number(storedBreakup.idCardFee ?? 0),
        labCharge: Number(storedBreakup.labCharge ?? 0),
        lateFine: Number(storedBreakup.lateFine ?? 0),
        other: Number(storedBreakup.other ?? 0)
      } : undefined,
      installmentMonth: String(payment.installmentMonth ?? ""),
      paymentMode: String(payment.paymentMode ?? ""),
      referenceNumber: String(payment.referenceNumber ?? ""),
      note: String(payment.note ?? "")
    };
  });
  const totalPaid = ledger.reduce((sum, row) => sum + row.amountPaid, 0);
  const lastPayment = ledger[0]?.paymentDate ?? null;
  const legacyTotal = legacyPayments.reduce((sum, entry) => sum + (entry.kind === "PAYMENT" ? entry.amountPaise : entry.kind === "REFUND" || entry.kind === "REVERSAL" ? -entry.amountPaise : 0), 0);
  const admDate = raw.admissionDate ?? raw.dateOfAdmission ?? null;
  const courseValue = String(raw.course || raw.courseName || "");
  const masterTotal = courseMaster?.totalFeePaise != null ? Number(courseMaster.totalFeePaise) / 100 : null;
  const feeSummary = buildStudentFeeSummary({
    student: {
      course: courseValue,
      totalFee: Number(raw.totalFee ?? raw.fee ?? 0),
      totalFeePaid: Number(raw.totalFeesPaid ?? 0),
      dueAmount: Number(raw.dueAmount ?? 0)
    },
    plan: feePlan
      ? {
          courseFeeTotal: feePlan.courseFeeTotal,
          discount: feePlan.discount,
          admissionFee: feePlan.admissionFee,
          registrationFee: feePlan.registrationFee,
          idCardFee: feePlan.idCardFee
        }
      : null,
    importedPayments: feePayments as never,
    manualPayments: (feePlan?.payments ?? []) as never,
    masterTotal
  });
  const feeRule = resolveCourseFee(courseValue, masterTotal);
  const schedule = buildInstallments({
    totalFee: feeSummary.payable,
    admissionFee: feeSummary.plan?.admissionFee ?? feeRule.admissionFee,
    installmentCount: feePlan?.installmentCount || feeRule.installmentCount,
    installmentAmount: feePlan?.installmentAmount || feeRule.installmentAmount,
    admissionDate: admDate
  });
  const allocation = allocatePaymentsFIFO(
    schedule,
    feeSummary.receipts
      .filter((receipt) => receipt.courseFeePaid > 0)
      .map((receipt) => ({ amount: receipt.courseFeePaid, paymentDate: receipt.paymentDate }))
  );
  const summaryView: StudentFeeSummaryView = {
    courseFeeTotal: feeSummary.courseFeeTotal,
    coursePaid: feeSummary.coursePaid,
    courseDue: feeSummary.due,
    instituteExtraCollected: feeSummary.totalInstituteExtras,
    totalCollected: feeSummary.totalCollected,
    receipts: feeSummary.receipts.length,
    feeStatus: feeSummary.feeStatus,
    discount: feeSummary.discount,
    extras: [
      { label: "Registration", amount: feeSummary.registrationCharges },
      { label: "ID Card", amount: feeSummary.idCardCharges },
      { label: "Lab", amount: feeSummary.labCharges },
      { label: "Late fine", amount: feeSummary.lateFine },
      { label: "Other", amount: feeSummary.otherCharges }
    ].filter((item) => item.amount > 0),
    installments: allocation.installments.map((item) => ({
      index: item.index,
      label: item.label,
      amount: item.amount,
      paid: item.paid,
      balance: item.balance,
      status: item.status,
      dueDate: item.dueDate ? item.dueDate.toISOString() : null
    }))
  };
  const photoUrl = student.photoUrl;
  const printPhotoUrl = studentPhotoUrl(student as Record<string, unknown>, identifiers[0]?.code || resolvedCode);
  const cardStudent = toIdCardStudent(raw as Record<string, unknown>, identifiers[0], enrollments[0]);
  const missingFields = Array.isArray(raw.missingFields) ? raw.missingFields as string[] : [];
  const dataIssues = Array.isArray(raw.dataIssues) ? raw.dataIssues as string[] : [];
  const profileUrl = (nextTab: string) => `/dashboard/students/${encodeURIComponent(resolvedCode)}?tab=${nextTab}`;

  return <section className="student-profile-page">
    <div className="page-heading">
      <div><span className="eyebrow">STUDENT 360 / PROFILE</span><h1>{String(raw.cleanName || student.fullName || "Name not recorded")}</h1><p>Registration number <span className="code-badge">{resolvedCode}</span> · {String(raw.course || raw.courseName || " Course not recorded")}</p></div>
      <div className="student-actions">
        <IdCardModalButton student={cardStudent} label="Generate / Print ID Card" className="date-chip profile-back" />
        <Link className="date-chip profile-back" href={`/dashboard/students/${studentId}/id-card`}>ID Card Studio</Link>
        <StudentRegistrationFormPrintButton student={printStudent} enrollment={enrollments[0] ? JSON.parse(JSON.stringify(enrollments[0])) : null} identifierCode={identifiers[0]?.code || resolvedCode} photoUrl={printPhotoUrl} />
        <Link className="date-chip profile-back" href={`/dashboard/students/${studentId}/edit`}>Edit Profile</Link>
        <PrintButton label="Print Fee Statement" />
        <Link className="date-chip profile-back" href="/dashboard/students"><ArrowLeft size={14} /> Back to students</Link>
      </div>
    </div>

    <StudentProfileHero studentId={studentId} student={JSON.parse(JSON.stringify(raw)) as Record<string, unknown>} enrollment={enrollments[0] ? JSON.parse(JSON.stringify(enrollments[0])) : null} identifierCode={identifiers[0]?.code || resolvedCode} photoUrl={photoUrl} photoVersion={Number(raw.photoVersion) || 0} />

    <div className="kpi-strip">
      <div><span>Total fees paid</span><strong className="tabular-nums">{formatINR(totalPaid)}</strong></div>
      <div><span>Total receipts</span><strong className="tabular-nums">{formatNumber(ledger.length)}</strong></div>
      <div><span>Last payment (D_O_P)</span><strong className="tabular-nums">{formatDate(lastPayment)}</strong></div>
      <div><span>Days since admission</span><strong className="tabular-nums">{daysSince(admDate) ?? "—"}</strong></div>
    </div>

    <div className="profile-tabs">
      <Link className={tab === "overview" ? "active" : ""} href={profileUrl("overview")}>Overview & Personal Info</Link>
      <Link className={tab === "fees" ? "active" : ""} href={profileUrl("fees")}>Fees Ledger ({ledger.length})</Link>
      <Link className={tab === "documents" ? "active" : ""} href={profileUrl("documents")}>ID Card & Documents</Link>
    </div>

    {tab === "overview" && <>
      <div className="profile-status-row">
        <span className={`status-pill ${raw.isProfileComplete ? "ok" : "warn"}`}>{raw.isProfileComplete ? "Profile Complete" : "Profile Incomplete"}</span>
        {missingFields.length > 0 && <span className="status-pill warn">Missing: {missingFields.join(", ")}</span>}
        {dataIssues.length > 0 && <span className="status-pill bad">Issues: {dataIssues.join(", ")}</span>}
        <Link className="table-link" href={`/dashboard/students/${studentId}/edit`}>Quick edit</Link>
      </div>
      <div className="profile-grid two-col">
        <article className="profile-panel"><div className="profile-panel-title"><Fingerprint size={17} /><h3>Personal information</h3></div>
          <dl className="profile-list">
            <div><dt>Father&apos;s name</dt><dd className={!raw.fatherName ? "flagged-field" : ""}>{String(raw.fatherName || "Missing — click Quick edit")}</dd></div>
            <div><dt>Date of birth</dt><dd className={!raw.dob ? "flagged-field" : ""}>{formatDate(raw.dob)} {raw.dob ? `(${ageFromDob(raw.dob) ?? "—"} yrs)` : ""}</dd></div>
            <div><dt>Gender</dt><dd className={!raw.gender ? "flagged-field" : ""}>{String(raw.gender || "Missing")}</dd></div>
            <div><dt>Qualification</dt><dd className={!raw.qualification ? "flagged-field" : ""}>{String(raw.qualification || "Missing")}</dd></div>
            <div><dt>Form No</dt><dd className={!raw.formNo ? "flagged-field" : ""}>{String(raw.formNo || "Missing")}</dd></div>
            <div><dt>Phone numbers</dt><dd className={!raw.primaryPhone ? "flagged-field" : ""}>{Array.isArray(raw.phones) && raw.phones.length ? raw.phones.map((phone) => <span key={String(phone)} className="phone-links"><a href={`tel:${phone}`}>{String(phone)}</a><a href={`https://wa.me/91${phone}`} target="_blank" rel="noreferrer">WhatsApp</a></span>) : "Missing"}</dd></div>
            <div className="form-full"><dt>Address</dt><dd className={!raw.address ? "flagged-field" : ""}>{String(raw.address || "Missing")}</dd></div>
          </dl>
        </article>
        <article className="profile-panel"><div className="profile-panel-title"><GraduationCap size={17} /><h3>Registration & course</h3></div><ul className="profile-list">
          <li><b>{resolvedCode}</b><span>Registration number (St_Code)</span></li>
          <li><b>{String(raw.course || raw.courseName || "—")}</b><span>Course</span></li>
          <li><b>{formatDate(admDate)}</b><span>Date of admission (D_O_A)</span></li>
          {identifiers.map((item) => <li key={String(item._id)}><b>{item.code}</b><span>{item.type}{item.isPrimary ? " · Primary" : ""}</span></li>)}
          {enrollments.map((item) => <li key={String(item._id)}><b>{item.courseNameSnapshot}</b><span>{item.registrationCode || "No registration code"} · {item.status}</span></li>)}
        </ul></article>
      </div>
      <StudentPersonalDetails student={JSON.parse(JSON.stringify(raw)) as Record<string, unknown>} enrollment={enrollments[0] ? JSON.parse(JSON.stringify(enrollments[0])) : null} />
    </>}

    {tab === "fees" && <>
      <StudentFeeSummaryPanel
        summary={summaryView}
        plan={feePlan ? {
          admissionFee: Number(feePlan.admissionFee ?? 0),
          registrationFee: Number(feePlan.registrationFee ?? 0),
          idCardFee: Number(feePlan.idCardFee ?? 0),
          discount: Number(feePlan.discount ?? 0),
          installmentCount: Number(feePlan.installmentCount ?? 0),
          installmentAmount: Number(feePlan.installmentAmount ?? 0)
        } : null}
      />
      <StudentFeePlanEditor
        stCode={resolvedCode}
        initial={feePlan ? {
          courseFeeTotal: Number(feePlan.courseFeeTotal ?? 0),
          discount: Number(feePlan.discount ?? 0),
          admissionFee: Number(feePlan.admissionFee ?? 0),
          registrationFee: Number(feePlan.registrationFee ?? 0),
          idCardFee: Number(feePlan.idCardFee ?? 0),
          installmentCount: Number(feePlan.installmentCount ?? 0),
          installmentAmount: Number(feePlan.installmentAmount ?? 0)
        } : null}
      />
      <FeeLedgerClient stCode={resolvedCode} payments={ledger} studentName={String(raw.cleanName || student.fullName || "")} totalFees={feeSummary.courseFeeTotal} dueAmount={feeSummary.due} />
      <section className="profile-fee-entry"><FeeReceiptWorkspace profileMode initialStCode={resolvedCode} initialName={String(raw.cleanName || student.fullName || "")} initialCourse={String(raw.course || raw.courseName || "")} initialTotalFee={Number(raw.totalFee ?? 0)} initialDueAmount={Number(raw.dueAmount ?? 0)} /></section>
      {legacyPayments.length > 0 && <article className="profile-panel"><div className="profile-panel-title"><Wallet size={17} /><h3>Legacy ledger entries</h3></div><div className="profile-total">{formatINR(legacyTotal / 100)}<small>{legacyPayments.length} legacy entries</small></div><ul className="profile-list">{legacyPayments.map((entry) => <li key={String(entry._id)}><b>{entry.kind} · {formatINR(entry.amountPaise / 100)}</b><span>{formatDate(entry.paidAt)} · {entry.receiptNumber || "No receipt number"}</span></li>)}</ul></article>}
    </>}

    {tab === "documents" && <div className="profile-grid two-col">
      <article className="profile-panel"><div className="profile-panel-title"><Fingerprint size={17} /><h3>ID card & documents</h3></div><p className="empty-copy">Printable ID card uses the mapped profile photo and canonical fields.</p><div className="student-actions"><IdCardModalButton student={cardStudent} label="Preview / Download ID Card" className="primary-action" /><Link className="secondary-action" href={`/dashboard/students/${studentId}/id-card`}>Open ID Card Studio</Link></div></article>
      <article className="profile-panel"><div className="profile-panel-title"><Wallet size={17} /><h3>Registration form</h3></div><p className="empty-copy">Print the complete admission registration form with the current profile data.</p><StudentRegistrationFormPrintButton student={printStudent} enrollment={enrollments[0] ? JSON.parse(JSON.stringify(enrollments[0])) : null} identifierCode={identifiers[0]?.code || resolvedCode} photoUrl={printPhotoUrl} /></article>
    </div>}
  </section>;
}
