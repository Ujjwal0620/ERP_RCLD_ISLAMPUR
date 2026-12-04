import RCLDLogo from "@/components/RCLDLogo";
import { formatDate, formatINR } from "@/lib/format";

export type FeeReceiptBreakup = {
  admissionFee: number;
  installment: number;
  registrationFee?: number;
  idCardFee?: number;
  labCharge: number;
  lateFine: number;
  examFee?: number;
  kits?: number;
  certificateCorrection?: number;
  other: number;
};

export type FeeReceiptData = {
  studentName: string;
  stCode: string;
  course: string;
  receiptNo: string;
  paymentDate: string;
  breakup: FeeReceiptBreakup;
  installmentMonth: string;
  paymentMode: string;
  referenceNumber: string;
  transactionId?: string;
  note: string;
  totalFees?: number;
  dueAmount?: number;
  courseFeeDueAfter?: number;
  lateFinePerMonth?: number;
  fineStartDay?: number;
  lateFineMonths?: string[];
};

const OTHER_ROWS = [
  ["Registration Fee", "registrationFee"],
  ["Lab Charge", "labCharge"],
  ["Late Fine", "lateFine"],
  ["ID Card Fee", "idCardFee"],
  ["Exam Fee", "examFee"],
  ["Kits", "kits"],
  ["Certificate Correction", "certificateCorrection"],
] as const;

export default function FeeReceiptSheet({ data }: { data: FeeReceiptData }) {
  const mainRows = [
    ["Admission Fee", data.breakup.admissionFee],
    ["Installment", data.breakup.installment],
  ] as const;
  const otherRows = OTHER_ROWS.map(([label, key]) => [label, Number(data.breakup[key] ?? 0)] as const);
  const mainTotal = mainRows.reduce((sum, [, amount]) => sum + Number(amount || 0), 0);
  const otherTotal = otherRows.reduce((sum, [, amount]) => sum + Number(amount || 0), 0);
  const legacyOther = Number(data.breakup.other || 0);
  const total = mainTotal + otherTotal + legacyOther;
  const mode = String(data.paymentMode ?? "").trim().toUpperCase() === "CASH" ? "CASH" : data.paymentMode ? "ONLINE" : "CASH";
  const reference = data.transactionId || data.referenceNumber;

  return <article className="rcld-fee-sheet" id="rcld-fee-receipt-print">
    <header className="rcld-fee-head">
      <RCLDLogo style={{ width: 46, height: 46 }} />
      <div><b>RASHTRIYA COMPUTER LITERACY DRIVE</b><span>STUDENT FEE RECEIPT</span></div>
      <div className="rcld-fee-head-meta"><span>Receipt No.</span><b>{data.receiptNo || "—"}</b><small>{formatDate(data.paymentDate)}</small></div>
    </header>
    <div className="rcld-fee-strip"><span>RCLD-ISLAMPUR</span><span>AEC Code:- RCLD/ISL-001</span><span>Deshbandhu Para Islampur</span></div>
    <div className="rcld-fee-main">
      <section className="rcld-fee-student">
        <div><span>Student Name</span><b>{data.studentName || "—"}</b></div>
        <div><span>Registration No.</span><b>{data.stCode || "—"}</b></div>
        <div><span>Course</span><b>{data.course || "—"}</b></div>
        <div><span>Installment Month</span><b>{data.installmentMonth || "—"}</b></div>
        <div><span>Total Fees</span><b>{formatINR(data.totalFees || 0)}</b></div>
        <div><span>Course Fee Due After This Receipt</span><b>{formatINR(data.courseFeeDueAfter ?? data.dueAmount ?? 0)}</b></div>
      </section>
      <section className="rcld-fee-amount"><span>Total Amount Received</span><b>{formatINR(total)}</b><small>Payment Mode: {mode}</small></section>
    </div>
    <table className="rcld-fee-table"><thead><tr><th>Fee purpose</th><th>Details</th><th>Amount</th></tr></thead><tbody>
      <tr className="rcld-fee-group"><td colSpan={3}>MAIN COURSE FEE — deducted from course balance</td></tr>
      {mainRows.map(([label, amount]) => <tr key={label}><td>{label}</td><td>{label === "Installment" ? data.installmentMonth || "—" : "—"}</td><td className="tabular-nums">{formatINR(Number(amount || 0))}</td></tr>)}
      <tr className="rcld-fee-subtotal"><td colSpan={2}>Main Course Fee Total</td><td className="tabular-nums">{formatINR(mainTotal)}</td></tr>
      <tr className="rcld-fee-group"><td colSpan={3}>OTHERS — not deducted from course balance</td></tr>
      {otherRows.map(([label, amount]) => <tr key={label}><td>{label}</td><td>{label === "Late Fine" && data.lateFineMonths?.length ? data.lateFineMonths.join(", ") : "—"}</td><td className="tabular-nums">{formatINR(amount)}</td></tr>)}
      {legacyOther > 0 && <tr><td>Other</td><td>{data.note || "Fee payment"}</td><td className="tabular-nums">{formatINR(legacyOther)}</td></tr>}
      <tr className="rcld-fee-subtotal"><td colSpan={2}>Others Fee Total</td><td className="tabular-nums">{formatINR(otherTotal + legacyOther)}</td></tr>
    </tbody><tfoot><tr><th colSpan={2}>Grand total</th><th className="tabular-nums">{formatINR(total)}</th></tr></tfoot></table>
    <div className="rcld-fee-terms"><b>Terms &amp; Conditions</b><span>1. ₹{data.lateFinePerMonth ?? 50} late fee applies after the {data.fineStartDay ?? 11}th of the month.</span><span>2. Fees are subject to AEC verification.</span><span>3. Admission fee is non-refundable.</span><span>4. Others charges never reduce the course fee due.</span></div>
    <footer className="rcld-fee-sign"><div><span>{data.transactionId ? "Transaction ID / UTR" : "Reference"}</span><b>{reference || "—"}</b></div><div className="rcld-fee-sign-line"><span>Authorized Signatory</span></div></footer>
  </article>;
}
