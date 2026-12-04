import { notFound, redirect } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Student from "@/models/Student";
import { firstStCode } from "@/lib/import/canonical";
import Enrollment from "@/models/Enrollment";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
export const dynamic = "force-dynamic";
const money = (paise: number) =>
  "₹" +
  (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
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
  const totalPaid = allPayments.reduce(
    (s, x) =>
      s +
      (x.kind === "PAYMENT"
        ? x.amountPaise
        : x.kind === "REFUND" || x.kind === "REVERSAL"
          ? -x.amountPaise
          : 0),
    0,
  );
  const registrationCode =
    firstStCode(
      student.stCode,
      student.normalizedStCode,
      student.studentNumber,
      student.regnNo,
    ) ||
    String(entry.studentIdentifier ?? "");
  const totalFeePaise = Math.round(Number(student.totalFee ?? 0) * 100);
  const duePaise = Math.max(0, totalFeePaise - totalPaid);
  const rawMode = String(entry.paymentMethod ?? "")
    .trim()
    .toUpperCase();
  const mode =
    rawMode === "CASH"
      ? "CASH"
      : rawMode && rawMode !== "UNKNOWN"
        ? "ONLINE"
        : "Not recorded";
  return (
    <main className="receipt-print">
      <div className="print-actions">
        <PrintButton label="Print fee receipt" />
        <a href={`/dashboard/students/${id}`}>Back to student</a>
      </div>
      <article className="receipt-sheet">
        <header>
          <img
            className="receipt-logo"
            src="/assets/logo.png"
            alt="RCLD logo"
          />
          <div>
            <h1>RASHTRIYA COMPUTER LITERACY DRIVE</h1>
            <h2>STUDENT FEE RECEIPT</h2>
          </div>
          <aside>
            <b>Payment Date</b>
            <span>{new Date(entry.paidAt).toLocaleDateString("en-IN")}</span>
            <b>Receipt No:</b>
            <span>{entry.receiptNumber || "Not assigned"}</span>
          </aside>
        </header>
        <div className="receipt-strip">
          <b>RCLD-ISLAMPUR</b>
          <b>AEC Code:- RCLD/ISL-001</b>
          <b>Deshbandhu Para Islampur</b>
        </div>
        <div className="receipt-two">
          <section>
            <h3>STUDENT DETAILS</h3>
            <p>
              Student Name <b>{student.fullName}</b>
              <span>
                Mobile No <b>{student.phoneNumbers?.[0] || ""}</b>
              </span>
            </p>
            <p>
              Course Name <b>{enrollment?.courseNameSnapshot || ""}</b>
              <span>
                Enrolment No{" "}
                <b>{enrollment?.registrationCode || registrationCode}</b>
              </span>
            </p>
            <p>
              Address <b>{student.address || ""}</b>
            </p>
          </section>
          <section>
            <h3>COURSE FEE BREAKUP</h3>
            <p>
              Total Fees <b>{money(totalFeePaise)}</b>
            </p>
            <p>
              Fees Paid <b>{money(totalPaid)}</b>
            </p>
            <p>
              Amount Due <b>{money(duePaise)}</b>
            </p>
          </section>
        </div>
        <h3 className="full-title">
          PAYMENT RECEIVED – COMPLETE TRANSACTION DETAILS
        </h3>
        <div className="receipt-two payment">
          <section>
            <p>
              Total Amount Received <b>{money(entry.amountPaise)}</b>
            </p>
            <p>
              Installment Month{" "}
              <b>{entry.paidAt ? new Date(entry.paidAt).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : "Not specified"}</b>
            </p>
            <div className="terms">
              <h4>TERMS & CONDITION</h4>
              <p>
                1) If any fee payment or installment is made after 11th of the
                month, a late fine of Rs 50 will be charged.
              </p>
              <p>
                2) The receipt is valid only after verification by authorized
                AEC.
              </p>
              <p>3) Fee once paid is non-refundable.</p>
              <p>
                4) Admission fee includes nominal charges for registration, ID
                Card, Course Module and Certificates.
              </p>
            </div>
          </section>
          <section>
            <h4>Fee Section / Purpose</h4>
            <table>
              <tbody>
                {[
                  "Admission Fee",
                  "Installment",
                  "Lab Charge",
                  "Late Fine",
                  "Others",
                ].map((x, i) => (
                  <tr key={x}>
                    <th>{x}</th>
                    <td>{i === 4 ? entry.note || "Fee payment" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mode">
              Payment Mode: <b>{mode}</b>
            </p>
            <p className="mode">
              Reference: <b>{entry.referenceNumber || "—"}</b>
            </p>
            <div className="sign">Authorized Signatory</div>
          </section>
        </div>
      </article>
      <style>{`
 .receipt-print{font:14px Arial,sans-serif;color:#111}.print-actions{display:flex;gap:16px;max-width:900px;margin:16px auto}.print-button{background:#0757a5;color:white;border:0;border-radius:6px;padding:10px 18px}.receipt-sheet{max-width:900px;margin:0 auto;border:2px solid #222;padding:4px;background:white}.receipt-sheet header{display:grid;grid-template-columns:90px 1fr 190px;align-items:center;gap:8px;min-height:88px}.receipt-logo{width:82px;height:82px;object-fit:contain}.receipt-sheet h1{text-align:center;color:#8150ef;font-size:25px;margin:0}.receipt-sheet h2{text-align:center;font-size:13px;margin:8px}.receipt-sheet header aside{height:100%;border-left:2px solid #222;padding:5px;display:grid;grid-template-columns:1fr;gap:4px}.receipt-sheet header aside span{border-bottom:1px solid #222;min-height:22px}.receipt-strip{display:flex;justify-content:space-between;background:#5ad9df;color:#001b65;padding:9px}.receipt-two{display:grid;grid-template-columns:2fr 1fr;gap:12px;margin-top:6px}.receipt-two section{border:1px solid #222}.receipt-two h3,.full-title{background:#07386c;color:white;padding:8px;margin:0;font-size:15px}.receipt-two p{padding:6px 10px;margin:0;border-bottom:1px solid #ddd;display:flex;justify-content:space-between;gap:8px}.receipt-two p b{font-weight:600}.receipt-two p span{display:flex;gap:8px}.full-title{margin-top:6px}.payment section>p:first-child,.payment section>p:nth-child(2){background:#5ad9df;font-weight:bold;min-height:45px}.terms{background:#ddd;margin:8px;padding:12px}.terms h4{text-align:center;margin:0 0 10px;font-size:16px}.terms p{display:block;border:0;padding:5px 0}.payment section>h4{background:#5ad9df;margin:0;padding:8px;color:#001b65}.payment table{width:100%;border-collapse:collapse}.payment th,.payment td{border:1px solid #222;padding:8px}.payment th{width:38%}.mode{display:block!important}.sign{margin:42px 10px 12px;border-top:1px solid #111;text-align:center;padding-top:8px;font-weight:bold}.receipt-two section:nth-child(2)>p{display:block}@media print{.print-actions{display:none!important}.receipt-sheet{max-width:none;border:2px solid #222;page-break-inside:avoid}@page{size:A4 portrait;margin:8mm}}`}</style>
    </main>
  );
}
