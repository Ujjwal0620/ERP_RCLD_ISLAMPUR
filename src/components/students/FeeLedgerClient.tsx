"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import FeeReceiptSheet, { type FeeReceiptData } from "@/components/students/FeeReceiptSheet";
import { printFeeReceipt } from "@/components/students/FeeReceiptWorkspace";

type ReceiptBreakup = FeeReceiptData["breakup"];

export type LedgerRow = {
  id: string;
  mrNo: string;
  paymentDate: string;
  amountPaid: number;
  course: string;
  source: string;
  admissionFee?: number;
  installmentFee?: number;
  otherFees?: { registrationFee: number; labCharge: number; lateFine: number; idCard: number; examFee: number; kits: number; certificateCorrection: number };
  otherFeesTotal?: number;
  breakup?: ReceiptBreakup;
  installmentMonth?: string;
  paymentMode?: string;
  referenceNumber?: string;
  transactionId?: string;
  note?: string;
};

const OTHERS_HEAD_LABELS: Array<[string, keyof NonNullable<LedgerRow["otherFees"]>]> = [
  ["REG FEE", "registrationFee"],
  ["LAB CHARGE", "labCharge"],
  ["LATE FINE", "lateFine"],
  ["EXAM FEE", "examFee"],
  ["ID CARD", "idCard"],
  ["KITS", "kits"],
  ["CERTIFICATE CR", "certificateCorrection"],
];

export default function FeeLedgerClient({ stCode, payments, studentName = "", totalFees = 0, dueAmount = 0 }: { stCode: string; payments: LedgerRow[]; studentName?: string; totalFees?: number; dueAmount?: number }) {
  const router = useRouter();
  const [rows, setRows] = useState(payments);
  const [showAdd, setShowAdd] = useState(false);
  const [receipt, setReceipt] = useState<LedgerRow | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ mrNo: "", paymentDate: "", amountPaid: "", course: "", paymentMode: "CASH" });
  const [editing, setEditing] = useState<string | null>(null);

  const total = rows.reduce((sum, row) => sum + Number(row.amountPaid || 0), 0);

  async function addPayment() {
    setError("");
    const response = await fetch("/api/admin/fees", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, stCode, amountPaid: Number(form.amountPaid), paymentMode: form.paymentMode }) });
    const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; payment?: Record<string, unknown> };
    if (!response.ok || !data.ok) { setError(data.error || "ADD_FAILED"); return; }
    const payment = data.payment ?? {};
    setRows((current) => [{ id: String(payment._id ?? ""), mrNo: form.mrNo, paymentDate: form.paymentDate, amountPaid: Number(form.amountPaid), course: form.course, source: "Manual" }, ...current]);
    setShowAdd(false);
    setForm({ mrNo: "", paymentDate: "", amountPaid: "", course: "", paymentMode: "CASH" });
    router.refresh();
  }

  async function saveEdit(row: LedgerRow) {
    const response = await fetch(`/api/admin/fees/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mrNo: row.mrNo, amountPaid: row.amountPaid, paymentDate: row.paymentDate, course: row.course }) });
    if (!response.ok) { setError("UPDATE_FAILED"); return; }
    setEditing(null);
    router.refresh();
  }

  async function remove(id: string) {
    const response = await fetch(`/api/admin/fees/${id}`, { method: "DELETE" });
    if (!response.ok) { setError("DELETE_FAILED"); return; }
    setRows((current) => current.filter((row) => row.id !== id));
    router.refresh();
  }

  return <div className="fee-ledger">
    <div className="fee-ledger-head">
      <h3>Complete Fees Ledger</h3>
      <button type="button" className="primary-action" onClick={() => setShowAdd(true)}>Add Fee Payment</button>
    </div>
    {error && <p className="form-error">{error}</p>}
    {rows.length === 0 ? (
      <div className="notice-panel"><b>No fee payments mapped</b><p>No receipts found for registration number {stCode}.</p><button type="button" className="primary-action" onClick={() => setShowAdd(true)}>Add First Fee Payment</button></div>
    ) : (
      <div className="student-table-wrap"><table className="student-table"><thead><tr><th>#</th><th>MR No</th><th>D_O_P</th><th>Admission</th><th>Installment</th><th>Others</th><th>Total</th><th>Mode</th><th>Course</th><th>Source</th><th>Actions</th></tr></thead><tbody>
        {rows.map((row, index) => <tr key={row.id || `${row.mrNo}-${index}`}>
          <td className="tabular-nums">{index + 1}</td>
          <td className="tabular-nums">{editing === row.id ? <input value={row.mrNo} onChange={(event) => setRows((current) => current.map((item) => item.id === row.id ? { ...item, mrNo: event.target.value } : item))} /> : row.mrNo || "—"}</td>
          <td className="tabular-nums">{editing === row.id ? <input type="date" value={String(row.paymentDate).slice(0, 10)} onChange={(event) => setRows((current) => current.map((item) => item.id === row.id ? { ...item, paymentDate: event.target.value } : item))} /> : formatDate(row.paymentDate)}</td>
          <td className="tabular-nums">{formatINR(row.breakup?.admissionFee ?? row.admissionFee ?? 0)}</td>
          <td className="tabular-nums">{formatINR(row.breakup?.installment ?? row.installmentFee ?? 0)}</td>
          <td className="tabular-nums" title={row.otherFees ? OTHERS_HEAD_LABELS.map(([label, key]) => `${label}: ${row.otherFees?.[key] ?? 0}`).join(" · ") : undefined}>{formatINR(row.breakup ? (row.breakup.registrationFee ?? 0) + (row.breakup.labCharge ?? 0) + (row.breakup.lateFine ?? 0) + (row.breakup.idCardFee ?? 0) + (row.breakup.examFee ?? 0) + (row.breakup.kits ?? 0) + (row.breakup.certificateCorrection ?? 0) + (row.breakup.other ?? 0) : row.otherFeesTotal ?? 0)}</td>
          <td className="tabular-nums">{editing === row.id ? <input type="number" value={row.amountPaid} onChange={(event) => setRows((current) => current.map((item) => item.id === row.id ? { ...item, amountPaid: Number(event.target.value) } : item))} /> : formatINR(row.amountPaid)}</td>
          <td><span className="status-pill" title={row.transactionId ? `Transaction ID / UTR: ${row.transactionId}` : undefined}>{row.paymentMode || "—"}</span></td>
          <td>{row.course || "—"}</td>
          <td><span className="status-pill">{row.source}</span></td>
          <td><div className="id-row-action">{editing === row.id ? <><button type="button" className="table-link" onClick={() => void saveEdit(row)}>Save</button><button type="button" className="table-link" onClick={() => setEditing(null)}>Cancel</button></> : <><button type="button" className="table-link" onClick={() => setReceipt(row)}>Print Receipt</button><button type="button" className="table-link" onClick={() => setEditing(row.id)}>Edit</button><button type="button" className="table-link" onClick={() => void remove(row.id)}>Delete</button></>}</div></td>
        </tr>)}
      </tbody><tfoot><tr><th colSpan={6}>Grand total paid</th><th className="tabular-nums">{formatINR(total)}</th><th colSpan={4}>{rows.length} receipt{rows.length === 1 ? "" : "s"}</th></tr></tfoot></table></div>
    )}

    {showAdd && <div className="id-modal-backdrop"><div className="id-modal"><div className="erp-card-head"><h3>Add fee payment</h3><button type="button" className="id-modal-close" onClick={() => setShowAdd(false)}>×</button></div>
      <div className="student-form-grid">
        <label className="student-filter-field"><span>MR No</span><input value={form.mrNo} onChange={(event) => setForm({ ...form, mrNo: event.target.value })} /></label>
        <label className="student-filter-field"><span>Payment date</span><input type="date" value={form.paymentDate} onChange={(event) => setForm({ ...form, paymentDate: event.target.value })} /></label>
        <label className="student-filter-field"><span>Amount (₹)</span><input type="number" value={form.amountPaid} onChange={(event) => setForm({ ...form, amountPaid: event.target.value })} /></label>
        <label className="student-filter-field"><span>Course</span><input value={form.course} onChange={(event) => setForm({ ...form, course: event.target.value })} /></label>
        <label className="student-filter-field"><span>Mode</span><select value={form.paymentMode} onChange={(event) => setForm({ ...form, paymentMode: event.target.value })}><option value="CASH">CASH</option><option value="ONLINE">ONLINE</option></select></label>
      </div>
      <div className="form-actions"><button type="button" className="primary-action" onClick={() => void addPayment()}>Save payment</button><button type="button" className="secondary-action" onClick={() => setShowAdd(false)}>Cancel</button></div>
    </div></div>}

    {receipt && <div className="id-modal-backdrop"><div className="id-modal"><div className="erp-card-head"><h3>Fee receipt</h3><button type="button" className="id-modal-close" onClick={() => setReceipt(null)}>×</button></div>
      <FeeReceiptSheet data={{
        studentName,
        stCode,
        course: receipt.course,
        receiptNo: receipt.mrNo,
        paymentDate: receipt.paymentDate,
        breakup: receipt.breakup ?? { admissionFee: 0, installment: 0, labCharge: 0, lateFine: 0, other: receipt.amountPaid },
        installmentMonth: receipt.installmentMonth || formatDate(receipt.paymentDate),
        paymentMode: receipt.paymentMode || "CASH",
        referenceNumber: receipt.referenceNumber || "",
        transactionId: receipt.transactionId || "",
        note: receipt.note || "Fee payment",
        totalFees,
        dueAmount
      }} />
      <div className="form-actions"><button type="button" className="primary-action" onClick={printFeeReceipt}>Print / Save as PDF</button></div>
    </div></div>}
  </div>;
}
