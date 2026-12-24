import { notFound, redirect } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import StudentFeeReceipt from "@/components/fees/StudentFeeReceipt";
import { buildStudentFeeReceiptData } from "@/lib/fees/receipt-data";
import { resolveDualStoreReceipt } from "@/lib/fees/receipt-lookup";
import { firstStCode } from "@/lib/import/canonical";
import Enrollment from "@/models/Enrollment";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
import Student from "@/models/Student";

export const dynamic = "force-dynamic";


export default async function FeeReceiptPage({
  params,
}: {
  params: Promise<{ id: string; entryId: string }>;
}) {
  try {
    await requirePermission("students.read");
  } catch (e) {
    if (e instanceof Error && e.message === "UNAUTHENTICATED")
      redirect("/login");
    return <p>Access restricted.</p>;
  }
  const { id, entryId } = await params;
  if (!/^[a-f\d]{24}$/i.test(id) || !/^[a-f\d]{24}$/i.test(entryId)) notFound();
  await connectToDatabase();

  const dual = await resolveDualStoreReceipt(id, entryId);
  if (dual) {
    return (
      <main className="receipt-print">
        <div className="print-actions print:hidden">
          <PrintButton label="Print fee receipt" />
          <a href={`/dashboard/students/${id}`}>Back to student</a>
        </div>
        <StudentFeeReceipt data={dual.data} />
      </main>
    );
  }

  // Legacy FeeLedgerEntry receipt fallback (read-only).
  const [student, entry] = await Promise.all([
    Student.findById(id).lean(),
    FeeLedgerEntry.findOne({ _id: entryId, studentId: id }).lean(),
  ]);
  if (!student || !entry || entry.kind !== "PAYMENT") notFound();
  const [enrollment, allPayments] = await Promise.all([
    Enrollment.findOne({ studentId: id, status: "ACTIVE" })
      .sort({ createdAt: -1 })
      .lean(),
    FeeLedgerEntry.find({
      studentId: id,
      kind: { $in: ["PAYMENT", "REFUND", "REVERSAL"] },
      paidAt: { $lte: entry.paidAt },
    })
      .select("kind amountPaise")
      .lean(),
  ]);
  const totalPaidRupees = allPayments.reduce(
    (sum, x) =>
      sum +
      (x.kind === "PAYMENT"
        ? x.amountPaise
        : x.kind === "REFUND" || x.kind === "REVERSAL"
          ? -x.amountPaise
          : 0),
    0,
  ) / 100;
  const registrationCode =
    firstStCode(
      student.stCode,
      student.normalizedStCode,
      student.studentNumber,
      student.regnNo,
    ) ||
    String(entry.studentIdentifier ?? "");
  const totalFeeRupees = Number(student.totalFee ?? 0);
  const rawMode = String(entry.paymentMethod ?? "").trim().toUpperCase();
  const mode = rawMode === "CASH" ? "CASH" : rawMode && rawMode !== "UNKNOWN" ? "ONLINE" : "CASH";
  const legacyData = buildStudentFeeReceiptData({
    row: {
      id: entryId,
      mrNo: String(entry.receiptNumber ?? ""),
      paymentDate: entry.paidAt as Date,
      amountPaid: Number(entry.amountPaise ?? 0) / 100,
      paymentMode: mode,
      transactionId: String(entry.referenceNumber ?? ""),
      installmentMonth: new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        month: "long",
        year: "numeric",
      }).format(entry.paidAt as Date),
    },
    studentName: String(student.fullName ?? ""),
    stCode: registrationCode,
    courseName: String(enrollment?.courseNameSnapshot ?? ""),
    courseDuration: String(student.courseDuration ?? ""),
    courseFee: totalFeeRupees,
    feesPaidTillDateOverride: totalPaidRupees,
  });

  return (
    <main className="receipt-print">
      <div className="print-actions print:hidden">
        <PrintButton label="Print fee receipt" />
        <a href={`/dashboard/students/${id}`}>Back to student</a>
      </div>
      <StudentFeeReceipt data={legacyData} />
    </main>
  );
}
