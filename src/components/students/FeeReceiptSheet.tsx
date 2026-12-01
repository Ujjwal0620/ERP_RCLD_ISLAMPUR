import RCLDLogo from "@/components/RCLDLogo";
import { formatDate, formatINR } from "@/lib/format";

export type FeeReceiptData = {
  studentName: string;
  stCode: string;
  course: string;
  receiptNo: string;
  paymentDate: string;
  breakup: {
    admissionFee: number;
    installment: number;
    registrationFee?: number;
    idCardFee?: number;
    labCharge: number;
    lateFine: number;
    other: number;
  };
  installmentMonth: string;
  paymentMode: string;
  referenceNumber: string;
  note: string;
  totalFees?: number;
  dueAmount?: number;
};

export default function FeeReceiptSheet({ data }: { data: FeeReceiptData }) {
  const rows = [
    ["Admission Fee", data.breakup.admissionFee],
    ["Installment", data.breakup.installment],
    ["Registration Fee", data.breakup.registrationFee ?? 0],
    ["ID Card Fee", data.breakup.idCardFee ?? 0],
    ["Lab Charge", data.breakup.labCharge],
    ["Late Fine", data.breakup.lateFine],
    ["Others", data.breakup.other]
  ] as const;
  const total = rows.reduce((sum, [, amount]) => sum + Number(amount || 0), 0);

  return <article className="rcld-fee-sheet" id="rcld-fee-receipt-print">
    <style>{`@page{size:A4 portrait;margin:8mm}`}</style>
    <header className="rcld-fee-head">
      <RCLDLogo style={{ width: 46, height: 46 }} />
      <div><b>RASHTRIYA COMPUTER LITERACY DRIVE</b><span>STUDENT FEE RECEIPT</span></div>
      <div className="rcld-fee-head-meta"><span>Receipt No.</span><b>{data.receiptNo || "—"}</b><small>{formatDate(data.paymentDate)}</small></div>
    </header>
    <div className="rcld-fee-strip"><span>RCLD-ISLAMPUR</span><span>AEC Code:- RCLD/ISL-001</span><span>Deshbandhu Para Islampur</span></div>
    <div className="rcld-fee-main">
      <section className="rcld-fee-student">
        <div><span>Student Name</span><b>{data.studentName || "—"}</b></div>
        <div><span>Registration No. (St_Code)</span><b>{data.stCode || "—"}</b></div>
        <div><span>Course</span><b>{data.course || "—"}</b></div>
        <div><span>Installment Month</span><b>{data.installmentMonth || "—"}</b></div>
        <div><span>Total Fees</span><b>{formatINR(data.totalFees || 0)}</b></div>
        <div><span>Amount Due</span><b>{formatINR(data.dueAmount || 0)}</b></div>
      </section>
      <section className="rcld-fee-amount"><span>Total Amount Received</span><b>{formatINR(total || data.breakup.other)}</b><small>Payment Mode: {data.paymentMode || "Cash"}</small></section>
    </div>
    <table className="rcld-fee-table"><thead><tr><th>Fee purpose</th><th>Details</th><th>Amount</th></tr></thead><tbody>
      {rows.map(([label, amount]) => <tr key={label}><td>{label}</td><td>{label === "Others" ? data.note || "Fee payment" : label === "Installment" ? data.installmentMonth || "—" : "—"}</td><td className="tabular-nums">{formatINR(Number(amount || 0))}</td></tr>)}
    </tbody><tfoot><tr><th colSpan={2}>Grand total</th><th className="tabular-nums">{formatINR(total)}</th></tr></tfoot></table>
    <div className="rcld-fee-terms"><b>Terms &amp; Conditions</b><span>1. ₹50 late fee applies after the 10th of the month.</span><span>2. Fees are subject to AEC verification.</span><span>3. Admission fee is non-refundable.</span><span>4. Library and laboratory charges are included where applicable.</span></div>
    <footer className="rcld-fee-sign"><div><span>Reference</span><b>{data.referenceNumber || "—"}</b></div><div className="rcld-fee-sign-line"><span>Authorized Signatory</span></div></footer>
  </article>;
}
