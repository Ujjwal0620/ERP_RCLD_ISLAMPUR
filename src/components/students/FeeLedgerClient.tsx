"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import StudentFeeReceipt from "@/components/fees/StudentFeeReceipt";
import { buildStudentFeeReceiptData, type ReceiptCopyMode, type StudentFeeReceiptData } from "@/lib/fees/receipt-data";
import { printFeeReceipt } from "@/components/students/FeeReceiptWorkspace";
import EditFeeEntryModal, { type EditableFeeRow } from "@/components/fees/EditFeeEntryModal";



export type LedgerRow = {
  id: string;
  /** FeePayment collection id, when this receipt has a mirrored document. */
  feePaymentId?: string;
  /** StudentFee plan subdocument id, when this receipt is stored on the plan. */
  planPaymentId?: string;
  mrNo: string;
  paymentDate: string;
  amountPaid: number;
  course: string;
  source: string;
  admissionFee?: number;
  installmentFee?: number;
  otherFees?: { registrationFee: number; labCharge: number; lateFine: number; idCard: number; examFee: number; kits: number; certificateCorrection: number; legacyOther?: number };
  otherFeesTotal?: number;
  breakup?: {
    admissionFee?: number;
    installment?: number;
    courseFee?: number;
    registrationFee?: number;
    idCardFee?: number;
    labCharge?: number;
    lateFine?: number;
    examFee?: number;
    kits?: number;
    certificateCorrection?: number;
    other?: number;
  };
  installmentMonth?: string;
  paymentMode?: string;
  referenceNumber?: string;
  transactionId?: string;
  note?: string;
};

type EditDraft = {
  mrNo: string;
  paymentDate: string;
  amountPaid: string;
  course: string;
  paymentMode: string;
  installmentMonth: string;
  note: string;
};

function toRowEditable(row: LedgerRow, stCode: string, studentName: string): EditableFeeRow {
  return {
    ...row,
    stCode,
    studentName,
  };
}

type ApiResponse = {
  ok?: boolean;
  error?: string;
  payment?: Record<string, unknown>;
  summary?: { totalFee?: number; totalPaid?: number; dueAmount?: number; feeStatus?: string } | null;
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

const EMPTY_FORM = { mrNo: "", paymentDate: "", amountPaid: "", course: "", paymentMode: "CASH" };

function isEditableId(row: LedgerRow): boolean {
  const candidate = row.feePaymentId || row.id;
  return /^[a-f\d]{24}$/i.test(candidate);
}

function toDateInput(value: string): string {
  const text = String(value ?? "");
  const match = text.match(/^\d{4}-\d{2}-\d{2}/);
  if (match) return match[0];
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function draftFromRow(row: LedgerRow): EditDraft {
  return {
    mrNo: row.mrNo ?? "",
    paymentDate: toDateInput(row.paymentDate),
    amountPaid: String(Number(row.amountPaid ?? 0)),
    course: row.course ?? "",
    paymentMode: String(row.paymentMode ?? "").toUpperCase() === "ONLINE" ? "ONLINE" : "CASH",
    installmentMonth: row.installmentMonth ?? "",
    note: row.note ?? "",
  };
}

function mergeSavedPayment(row: LedgerRow, payment: Record<string, unknown>, draft: EditDraft): LedgerRow {
  const serverBreakup = payment.breakup && typeof payment.breakup === "object"
    ? (payment.breakup as NonNullable<LedgerRow["breakup"]>)
    : null;
  const otherFees = payment.otherFees && typeof payment.otherFees === "object"
    ? (payment.otherFees as Record<string, number | undefined>)
    : null;
  // `buildFeePaymentFields` only returns the core breakup heads, so merge it
  // over the existing row and pull the remaining heads (exam/kits/certificate)
  // from `otherFees`. This keeps the printable receipt complete after an edit.
  const breakup: NonNullable<LedgerRow["breakup"]> | undefined = serverBreakup
    ? {
        ...row.breakup,
        ...serverBreakup,
        registrationFee: otherFees?.registrationFee ?? serverBreakup.registrationFee,
        idCardFee: otherFees?.idCard ?? serverBreakup.idCardFee,
        labCharge: otherFees?.labCharge ?? serverBreakup.labCharge,
        lateFine: otherFees?.lateFine ?? serverBreakup.lateFine,
        examFee: otherFees?.examFee ?? row.breakup?.examFee ?? 0,
        kits: otherFees?.kits ?? row.breakup?.kits ?? 0,
        certificateCorrection: otherFees?.certificateCorrection ?? row.breakup?.certificateCorrection ?? 0,
        other: otherFees?.legacyOther ?? serverBreakup.other ?? 0,
      }
    : row.breakup;
  return {
    ...row,
    mrNo: String(payment.mrNo ?? draft.mrNo),
    paymentDate: payment.paymentDate
      ? new Date(String(payment.paymentDate)).toISOString()
      : draft.paymentDate,
    amountPaid: Number(payment.amountPaid ?? draft.amountPaid),
    course: String(payment.course ?? draft.course),
    paymentMode: String(payment.paymentMode ?? draft.paymentMode),
    installmentMonth: String(payment.installmentMonth ?? draft.installmentMonth),
    note: String(payment.note ?? draft.note),
    admissionFee: breakup ? breakup.admissionFee : row.admissionFee,
    installmentFee: breakup ? breakup.installment : row.installmentFee,
    breakup,
  };
}

export default function FeeLedgerClient({ stCode, payments, studentName = "", totalFees = 0, courseName = "", courseDuration = "" }: { stCode: string; payments: LedgerRow[]; studentName?: string; totalFees?: number; dueAmount?: number; courseName?: string; courseDuration?: string }) {
  const router = useRouter();
  const [rows, setRows] = useState(payments);
  const [showAdd, setShowAdd] = useState(false);
  const [receipt, setReceipt] = useState<LedgerRow | null>(null);
  const [copyMode, setCopyMode] = useState<ReceiptCopyMode>("single");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [editRow, setEditRow] = useState<LedgerRow | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [deleteTargets, setDeleteTargets] = useState<LedgerRow[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Always resync with the server-rendered rows after router.refresh().
  useEffect(() => {
    setRows(payments);
    setSelected((previous) => {
      const visible = new Set(payments.map((row) => row.id));
      return new Set([...previous].filter((id) => visible.has(id)));
    });
  }, [payments]);

  const total = rows.reduce((sum, row) => sum + Number(row.amountPaid || 0), 0);
  const allSelected = useMemo(() => rows.length > 0 && rows.every((row) => selected.has(row.id)), [rows, selected]);

  function clearMessages() {
    setError("");
    setSuccess("");
  }

  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map((row) => row.id)));
  }

  async function addPayment() {
    clearMessages();
    const amount = Number(form.amountPaid);
    if (!form.mrNo.trim() || !form.paymentDate || !Number.isFinite(amount) || amount <= 0) {
      setError("Enter an MR No., payment date and an amount greater than zero.");
      return;
    }
    setBusyId("add");
    try {
      const response = await fetch("/api/admin/fees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, stCode, amountPaid: amount, paymentMode: form.paymentMode }),
      });
      const data = (await response.json().catch(() => ({}))) as ApiResponse;
      if (!response.ok || !data.ok) {
        setError(data.error || "Could not save this payment.");
        return;
      }
      const payment = data.payment ?? {};
      setRows((current) => [{
        id: String(payment._id ?? ""),
        feePaymentId: String(payment._id ?? ""),
        mrNo: String(payment.mrNo ?? form.mrNo),
        paymentDate: String(payment.paymentDate ?? form.paymentDate),
        amountPaid: Number(payment.amountPaid ?? amount),
        course: String(payment.course ?? form.course),
        source: "Manual",
        paymentMode: String(payment.paymentMode ?? form.paymentMode),
      }, ...current]);
      setShowAdd(false);
      setForm(EMPTY_FORM);
      setSuccess("Payment added and student balance recalculated.");
      router.refresh();
    } catch {
      setError("Network error while saving the payment. Please retry.");
    } finally {
      setBusyId(null);
    }
  }

  function beginEdit(row: LedgerRow) {
    clearMessages();
    setEditRow(row);
    setEditDraft(draftFromRow(row));
  }

  function cancelEdit() {
    setEditRow(null);
    setEditDraft(null);
  }

  async function saveEdit(payload: Record<string, unknown>) {
    if (!editRow) return;
    const row = editRow;
    const draft: EditDraft = {
      mrNo: String(payload.mrNo ?? row.mrNo ?? ""),
      paymentDate: String(payload.paymentDate ?? toDateInput(row.paymentDate) ?? ""),
      amountPaid: String(
        Number(payload.admissionFee ?? 0) +
        Number(payload.installmentFee ?? 0) +
        Object.values((payload.otherFees as Record<string, unknown>) || {}).reduce<number>((s, v) => s + (Number(v) || 0), 0)
      ),
      course: String(payload.course ?? row.course ?? ""),
      paymentMode: String(payload.paymentMode ?? row.paymentMode ?? "CASH"),
      installmentMonth: String(payload.installmentMonth ?? row.installmentMonth ?? ""),
      note: String(payload.note ?? row.note ?? ""),
    };
    setBusyId(row.id);
    clearMessages();
    try {
      const target = row.feePaymentId || row.id;
      const response = await fetch(`/api/admin/fees/${encodeURIComponent(target)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as ApiResponse;
      if (!response.ok || !data.ok) {
        setError(data.error || "Could not update this payment. The original values are unchanged.");
        return;
      }
      const payment = data.payment ?? {};
      // Optimistic merge: prefer server response but also reflect the sent head breakdown
      // so the row shows section-level changes immediately.
      const other = (payload.otherFees || {}) as Record<string, number>;
      const mergedLocal: LedgerRow = {
        ...row,
        mrNo: draft.mrNo,
        paymentDate: draft.paymentDate,
        amountPaid: Number(draft.amountPaid),
        course: draft.course,
        paymentMode: draft.paymentMode,
        installmentMonth: draft.installmentMonth,
        note: draft.note,
        admissionFee: Number(payload.admissionFee ?? 0),
        installmentFee: Number(payload.installmentFee ?? 0),
        otherFees: {
          registrationFee: Number(other.registrationFee ?? 0),
          labCharge: Number(other.labCharge ?? 0),
          lateFine: Number(other.lateFine ?? 0),
          idCard: Number(other.idCard ?? 0),
          examFee: Number(other.examFee ?? 0),
          kits: Number(other.kits ?? 0),
          certificateCorrection: Number(other.certificateCorrection ?? 0),
          legacyOther: Number(other.legacyOther ?? 0),
        },
        otherFeesTotal: Object.values(other).reduce<number>((s, v) => s + (Number(v) || 0), 0),
        breakup: {
          ...(row.breakup || {}),
          admissionFee: Number(payload.admissionFee ?? 0),
          installment: Number(payload.installmentFee ?? 0),
          registrationFee: Number(other.registrationFee ?? 0),
          labCharge: Number(other.labCharge ?? 0),
          lateFine: Number(other.lateFine ?? 0),
          idCardFee: Number(other.idCard ?? 0),
          examFee: Number(other.examFee ?? 0),
          kits: Number(other.kits ?? 0),
          certificateCorrection: Number(other.certificateCorrection ?? 0),
          other: Number(other.legacyOther ?? 0),
        },
        referenceNumber: String(payload.referenceNumber ?? row.referenceNumber ?? ""),
        transactionId: String(payload.transactionId ?? row.transactionId ?? ""),
      };
      const merged = mergeSavedPayment(mergedLocal, payment, draft);
      // If server didn't echo full breakup, keep our local merged breakdown.
      if (!payment.breakup) {
        merged.admissionFee = mergedLocal.admissionFee;
        merged.installmentFee = mergedLocal.installmentFee;
        merged.otherFees = mergedLocal.otherFees;
        merged.otherFeesTotal = mergedLocal.otherFeesTotal;
        merged.breakup = mergedLocal.breakup;
      }
      setRows((current) => current.map((item) => (item.id === row.id ? merged : item)));
      setEditRow(null);
      setEditDraft(null);
      setSuccess("Payment updated and student balance recalculated.");
      router.refresh();
    } catch {
      setError("Network error while updating the payment. The original values are unchanged.");
    } finally {
      setBusyId(null);
    }
  }

  function requestDelete(targets: LedgerRow[]) {
    if (!targets.length) return;
    clearMessages();
    setDeleteTargets(targets);
  }

  async function confirmDelete() {
    if (!deleteTargets?.length) return;
    const targets = deleteTargets;
    setDeleting(true);
    clearMessages();
    try {
      if (targets.length === 1) {
        const row = targets[0];
        const target = row.feePaymentId || row.id;
        const response = await fetch(`/api/admin/fees/${encodeURIComponent(target)}`, { method: "DELETE" });
        const data = (await response.json().catch(() => ({}))) as ApiResponse;
        if (!response.ok || !data.ok) {
          setError(data.error || "Could not delete this payment. Nothing was removed.");
          return;
        }
      } else {
        const response = await fetch("/api/admin/fees/bulk-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stCode,
            receipts: targets.map((row) => ({
              feePaymentId: row.feePaymentId || "",
              planPaymentId: row.planPaymentId || "",
              mrNo: row.mrNo,
            })),
          }),
        });
        const data = (await response.json().catch(() => ({}))) as ApiResponse;
        if (!response.ok || !data.ok) {
          setError(data.error || "Could not delete the selected payments. Nothing was removed.");
          return;
        }
      }

      const removed = new Set(targets.map((row) => row.id));
      setRows((current) => current.filter((row) => !removed.has(row.id)));
      setSelected((current) => new Set([...current].filter((id) => !removed.has(id))));
      setReceipt(null);
      setEditRow(null);
      setEditDraft(null);
      setDeleteTargets(null);
      setSuccess(
        targets.length === 1
          ? "Payment deleted and student balance recalculated."
          : `${targets.length} payments deleted and student balances recalculated.`,
      );
      router.refresh();
    } catch {
      setError("Network error while deleting the payment. Nothing was removed.");
    } finally {
      setDeleting(false);
    }
  }

  const singleDelete = deleteTargets?.length === 1 ? deleteTargets[0] : null;

  return <div className="fee-ledger">
    <div className="fee-ledger-head">
      <h3>Complete Fees Ledger</h3>
      <button type="button" className="primary-action" onClick={() => { clearMessages(); setShowAdd(true); }}>Add Fee Payment</button>
    </div>
    {error && !editRow && <p className="form-error" role="alert">{error}</p>}
    {success && <p className="form-success" role="status">{success}</p>}
    {rows.length === 0 ? (
      <div className="notice-panel"><b>No fee payments mapped</b><p>No receipts found for registration number {stCode}.</p><button type="button" className="primary-action" onClick={() => { clearMessages(); setShowAdd(true); }}>Add First Fee Payment</button></div>
    ) : (
      <>
        <div className="student-bulk-bar">
          <span>{selected.size ? `${selected.size} receipt${selected.size === 1 ? "" : "s"} selected` : "Select receipts to delete multiple at once"}</span>
          <button type="button" className="secondary-action danger-action" disabled={deleting || selected.size === 0} onClick={() => requestDelete(rows.filter((row) => selected.has(row.id)))}>
            {deleting ? "Deleting…" : `Delete selected${selected.size ? ` (${selected.size})` : ""}`}
          </button>
        </div>
        <div className="student-table-wrap"><table className="student-table"><thead><tr>
          <th><input type="checkbox" aria-label="Select all receipts" checked={allSelected} onChange={toggleAll} /></th>
          <th>#</th><th>MR No</th><th>D_O_P</th><th>Admission</th><th>Installment</th><th>Others</th><th>Total</th><th>Mode</th><th>Course</th><th>Source</th><th>Actions</th>
        </tr></thead><tbody>
        {rows.map((row, index) => <tr key={row.id || `${row.mrNo}-${index}`} className={selected.has(row.id) ? "selected-row" : undefined}>
          <td><input type="checkbox" aria-label={`Select receipt ${row.mrNo || index + 1}`} checked={selected.has(row.id)} onChange={() => toggle(row.id)} /></td>
          <td className="tabular-nums">{index + 1}</td>
          <td className="tabular-nums">{row.mrNo || "—"}</td>
          <td className="tabular-nums">{formatDate(row.paymentDate)}</td>
          <td className="tabular-nums">{formatINR(row.breakup?.admissionFee ?? row.admissionFee ?? 0)}</td>
          <td className="tabular-nums">{formatINR(row.breakup?.installment ?? row.installmentFee ?? 0)}</td>
          <td className="tabular-nums" title={row.otherFees ? OTHERS_HEAD_LABELS.map(([label, key]) => `${label}: ${row.otherFees?.[key] ?? 0}`).join(" · ") : undefined}>{formatINR(row.breakup ? (row.breakup.registrationFee ?? 0) + (row.breakup.labCharge ?? 0) + (row.breakup.lateFine ?? 0) + (row.breakup.idCardFee ?? 0) + (row.breakup.examFee ?? 0) + (row.breakup.kits ?? 0) + (row.breakup.certificateCorrection ?? 0) + (row.breakup.other ?? 0) : row.otherFeesTotal ?? 0)}</td>
          <td className="tabular-nums">{formatINR(row.amountPaid)}</td>
          <td><span className="status-pill" title={row.transactionId ? `Transaction ID / UTR: ${row.transactionId}` : undefined}>{row.paymentMode || "—"}</span></td>
          <td>{row.course || "—"}</td>
          <td><span className="status-pill">{row.source}</span></td>
          <td><div className="id-row-action">
            <button type="button" className="table-link" onClick={() => setReceipt(row)}>Print Receipt</button>
            {isEditableId(row) && <button type="button" className="table-link" disabled={busyId === row.id || deleting} onClick={() => beginEdit(row)}>{busyId === row.id ? "Saving…" : "Edit"}</button>}
            <button type="button" className="table-link" disabled={deleting} onClick={() => requestDelete([row])}>{deleting && deleteTargets?.some((target) => target.id === row.id) ? "Deleting…" : "Delete"}</button>
          </div></td>
        </tr>)}
      </tbody><tfoot><tr><th colSpan={7}>Grand total paid</th><th className="tabular-nums">{formatINR(total)}</th><th colSpan={4}>{rows.length} receipt{rows.length === 1 ? "" : "s"}</th></tr></tfoot></table></div>
      </>
    )}

    {showAdd && <div className="id-modal-backdrop"><div className="id-modal"><div className="erp-card-head"><h3>Add fee payment</h3><button type="button" className="id-modal-close" onClick={() => setShowAdd(false)}>×</button></div>
      <div className="student-form-grid">
        <label className="student-filter-field"><span>MR No</span><input value={form.mrNo} onChange={(event) => setForm({ ...form, mrNo: event.target.value })} /></label>
        <label className="student-filter-field"><span>Payment date</span><input type="date" value={form.paymentDate} onChange={(event) => setForm({ ...form, paymentDate: event.target.value })} /></label>
        <label className="student-filter-field"><span>Amount (₹)</span><input type="number" min="0" value={form.amountPaid} onChange={(event) => setForm({ ...form, amountPaid: event.target.value })} /></label>
        <label className="student-filter-field"><span>Course</span><input value={form.course} onChange={(event) => setForm({ ...form, course: event.target.value })} /></label>
        <label className="student-filter-field"><span>Mode</span><select value={form.paymentMode} onChange={(event) => setForm({ ...form, paymentMode: event.target.value })}><option value="CASH">CASH</option><option value="ONLINE">ONLINE</option></select></label>
      </div>
      <div className="form-actions"><button type="button" className="primary-action" disabled={busyId === "add"} onClick={() => void addPayment()}>{busyId === "add" ? "Saving…" : "Save payment"}</button><button type="button" className="secondary-action" onClick={() => setShowAdd(false)}>Cancel</button></div>
    </div></div>}

    {editRow && editDraft && (
      <EditFeeEntryModal
        row={toRowEditable(editRow, stCode, studentName)}
        stCode={stCode}
        studentName={studentName}
        busy={busyId === editRow.id}
        error={error}
        onCancel={cancelEdit}
        onSave={saveEdit}
      />
    )}

    {deleteTargets && deleteTargets.length > 0 && <div className="id-modal-backdrop"><div className="id-modal"><div className="erp-card-head"><h3>Delete fee payment</h3><button type="button" className="id-modal-close" onClick={() => setDeleteTargets(null)}>×</button></div>
      {singleDelete ? (
        <div>
          <p>Delete payment receipt <b>{singleDelete.mrNo || "—"}</b> dated <b>{formatDate(singleDelete.paymentDate)}</b>? This will remove ONLY this receipt.</p>
          <ul style={{ margin: '8px 0 0 18px' }}>
            <li>Admission: <b>{formatINR(singleDelete.breakup?.admissionFee ?? singleDelete.admissionFee ?? 0)}</b> · Installment: <b>{formatINR(singleDelete.breakup?.installment ?? singleDelete.installmentFee ?? 0)}</b></li>
            <li>Others (Lab/Reg/Late/ID/Exam/Kits/Cert/Other): <b>{formatINR((singleDelete.breakup?.registrationFee ?? 0) + (singleDelete.breakup?.labCharge ?? 0) + (singleDelete.breakup?.lateFine ?? 0) + (singleDelete.breakup?.idCardFee ?? 0) + (singleDelete.breakup?.examFee ?? 0) + (singleDelete.breakup?.kits ?? 0) + (singleDelete.breakup?.certificateCorrection ?? 0) + (singleDelete.breakup?.other ?? 0) || (singleDelete.otherFeesTotal ?? 0))}</b></li>
            <li>Total: <b>{formatINR(singleDelete.amountPaid)}</b></li>
          </ul>
          <p style={{ marginTop: 8, color: '#92400e' }}>Main Course Fee (Admission + Installment) will be added back to the student&apos;s Course Fee Due. A pre-delete audit snapshot will be preserved.</p>
        </div>
      ) : (
        <div>
          <p>Delete {deleteTargets.length} selected fee receipts? The student&apos;s total paid and due balance will be recalculated automatically.</p>
          <ul>{deleteTargets.map((row) => <li key={row.id}>{row.mrNo || "—"} · {formatINR(row.amountPaid)} · {formatDate(row.paymentDate)}</li>)}</ul>
        </div>
      )}
      <div className="form-actions"><button type="button" className="secondary-action danger-action" disabled={deleting} onClick={() => void confirmDelete()}>{deleting ? "Deleting…" : "Delete payment"}</button><button type="button" className="secondary-action" disabled={deleting} onClick={() => setDeleteTargets(null)}>Cancel</button></div>
    </div></div>}

    {receipt && (() => {
      const data: StudentFeeReceiptData = buildStudentFeeReceiptData({
        row: receipt,
        allRows: rows,
        studentName,
        stCode,
        courseName: receipt.course || courseName,
        courseDuration,
        courseFee: totalFees,
      });
      return <div className="id-modal-backdrop"><div className="id-modal sfr-modal print:hidden"><div className="erp-card-head"><h3>Fee receipt</h3><button type="button" className="id-modal-close" onClick={() => setReceipt(null)}>×</button></div>
        <div className="fee-receipt-copy-toggle print:hidden">
          <label className={copyMode === "single" ? "active" : ""}><input type="radio" name="ledgerCopyMode" checked={copyMode === "single"} onChange={() => setCopyMode("single")} /> Single Copy (Half-A4)</label>
          <label className={copyMode === "double" ? "active" : ""}><input type="radio" name="ledgerCopyMode" checked={copyMode === "double"} onChange={() => setCopyMode("double")} /> 2-Up (Student + Office on A4)</label>
        </div>
        <StudentFeeReceipt data={data} mode={copyMode} />
        <div className="form-actions print:hidden"><button type="button" className="primary-action" onClick={printFeeReceipt}>Print Receipt (Half-A4)</button><button type="button" className="secondary-action" onClick={() => setReceipt(null)}>Close</button></div>
      </div></div>;
    })()}
  </div>;
}
