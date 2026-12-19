"use client";

import { useEffect, useMemo, useState } from "react";
import { formatINR } from "@/lib/format";

export type EditableFeeRow = {
  id: string;
  feePaymentId?: string;
  planPaymentId?: string;
  stCode?: string;
  studentName?: string;
  mrNo: string;
  paymentDate: string;
  amountPaid: number;
  course: string;
  source?: string;
  admissionFee?: number;
  installmentFee?: number;
  otherFees?: {
    registrationFee: number;
    labCharge: number;
    lateFine: number;
    idCard: number;
    examFee: number;
    kits: number;
    certificateCorrection: number;
    legacyOther?: number;
  };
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

type Props = {
  row: EditableFeeRow;
  stCode: string;
  studentName?: string;
  busy?: boolean;
  error?: string;
  onCancel: () => void;
  onSave: (payload: Record<string, unknown>) => Promise<void> | void;
};

type HeadKey =
  | "registrationFee"
  | "labCharge"
  | "lateFine"
  | "idCard"
  | "examFee"
  | "kits"
  | "certificateCorrection";

const HEADS: Array<{ key: HeadKey; label: string; breakupKey: keyof NonNullable<EditableFeeRow["breakup"]> }> = [
  { key: "registrationFee", label: "Registration Fee", breakupKey: "registrationFee" },
  { key: "labCharge", label: "Lab Charge", breakupKey: "labCharge" },
  { key: "lateFine", label: "Late Fine", breakupKey: "lateFine" },
  { key: "idCard", label: "ID Card", breakupKey: "idCardFee" },
  { key: "examFee", label: "Exam Fee", breakupKey: "examFee" },
  { key: "kits", label: "Kits", breakupKey: "kits" },
  { key: "certificateCorrection", label: "Certificate Correction", breakupKey: "certificateCorrection" },
];

function toDateInput(value: string): string {
  const text = String(value ?? "");
  const m = text.match(/^\d{4}-\d{2}-\d{2}/);
  if (m) return m[0];
  const d = new Date(text);
  if (Number.isNaN(d.getTime())) return "";
  // Use IST-safe local date parts via en-CA in Asia/Kolkata
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function money(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export default function EditFeeEntryModal({ row, stCode, studentName, busy, error, onCancel, onSave }: Props) {
  const initial = useMemo(() => {
    const admission = money(row.admissionFee ?? row.breakup?.admissionFee);
    const installment = money(row.installmentFee ?? row.breakup?.installment ?? row.breakup?.courseFee);
    const other = {
      registrationFee: money(row.otherFees?.registrationFee ?? row.breakup?.registrationFee),
      labCharge: money(row.otherFees?.labCharge ?? row.breakup?.labCharge),
      lateFine: money(row.otherFees?.lateFine ?? row.breakup?.lateFine),
      idCard: money(row.otherFees?.idCard ?? row.breakup?.idCardFee),
      examFee: money(row.otherFees?.examFee ?? row.breakup?.examFee),
      kits: money(row.otherFees?.kits ?? row.breakup?.kits),
      certificateCorrection: money(row.otherFees?.certificateCorrection ?? row.breakup?.certificateCorrection),
    };
    const legacyOther = money(row.otherFees?.legacyOther ?? row.breakup?.other);
    return { admission, installment, other, legacyOther };
  }, [row]);

  const [mrNo, setMrNo] = useState(row.mrNo ?? "");
  const [paymentDate, setPaymentDate] = useState(toDateInput(row.paymentDate));
  const [paymentMode, setPaymentMode] = useState(String(row.paymentMode ?? "CASH").toUpperCase() === "ONLINE" ? "ONLINE" : "CASH");
  const [installmentMonth, setInstallmentMonth] = useState(row.installmentMonth ?? "");
  const [transactionId, setTransactionId] = useState(row.transactionId ?? row.referenceNumber ?? "");
  const [referenceNumber, setReferenceNumber] = useState(row.referenceNumber ?? "");
  const [note, setNote] = useState(row.note ?? "");
  const [course, setCourse] = useState(row.course ?? "");
  const [admissionFee, setAdmissionFee] = useState(String(initial.admission || ""));
  const [installmentFee, setInstallmentFee] = useState(String(initial.installment || ""));
  const [enabled, setEnabled] = useState<Record<HeadKey, boolean>>({
    registrationFee: initial.other.registrationFee > 0,
    labCharge: initial.other.labCharge > 0,
    lateFine: initial.other.lateFine > 0,
    idCard: initial.other.idCard > 0,
    examFee: initial.other.examFee > 0,
    kits: initial.other.kits > 0,
    certificateCorrection: initial.other.certificateCorrection > 0,
  });
  const [otherAmounts, setOtherAmounts] = useState<Record<HeadKey, string>>({
    registrationFee: initial.other.registrationFee ? String(initial.other.registrationFee) : "",
    labCharge: initial.other.labCharge ? String(initial.other.labCharge) : "",
    lateFine: initial.other.lateFine ? String(initial.other.lateFine) : "",
    idCard: initial.other.idCard ? String(initial.other.idCard) : "",
    examFee: initial.other.examFee ? String(initial.other.examFee) : "",
    kits: initial.other.kits ? String(initial.other.kits) : "",
    certificateCorrection: initial.other.certificateCorrection ? String(initial.other.certificateCorrection) : "",
  });
  const [legacyOther, setLegacyOther] = useState(String(initial.legacyOther || ""));
  const [keepLegacyOther, setKeepLegacyOther] = useState(initial.legacyOther > 0);
  const [localError, setLocalError] = useState("");

  useEffect(() => { setLocalError(""); }, [mrNo, paymentDate, admissionFee, installmentFee, otherAmounts, legacyOther, keepLegacyOther]);

  const admission = money(admissionFee);
  const installment = money(installmentFee);
  const mainTotal = Math.round((admission + installment) * 100) / 100;
  const othersBreakdown: Record<HeadKey, number> = {
    registrationFee: enabled.registrationFee ? money(otherAmounts.registrationFee) : 0,
    labCharge: enabled.labCharge ? money(otherAmounts.labCharge) : 0,
    lateFine: enabled.lateFine ? money(otherAmounts.lateFine) : 0,
    idCard: enabled.idCard ? money(otherAmounts.idCard) : 0,
    examFee: enabled.examFee ? money(otherAmounts.examFee) : 0,
    kits: enabled.kits ? money(otherAmounts.kits) : 0,
    certificateCorrection: enabled.certificateCorrection ? money(otherAmounts.certificateCorrection) : 0,
  };
  const legacyOtherAmount = keepLegacyOther ? money(legacyOther) : 0;
  const othersTotal = Math.round((Object.values(othersBreakdown).reduce((s, n) => s + n, 0) + legacyOtherAmount) * 100) / 100;
  const grandTotal = Math.round((mainTotal + othersTotal) * 100) / 100;
  const originalTotal = money(row.amountPaid);
  const diff = Math.round((grandTotal - originalTotal) * 100) / 100;

  async function submit() {
    setLocalError("");
    if (!mrNo.trim()) return setLocalError("MR No. is required.");
    if (!paymentDate) return setLocalError("Payment date is required.");
    if (grandTotal <= 0) return setLocalError("Total receipt amount must be greater than zero.");
    // validate no negatives
    const nums = [admissionFee, installmentFee, ...Object.values(otherAmounts), legacyOther];
    if (nums.some((v) => String(v).trim() !== "" && Number(v) < 0)) return setLocalError("Fee amounts cannot be negative.");
    if (paymentMode === "ONLINE" && !transactionId.trim()) return setLocalError("Transaction ID / UTR is required for ONLINE payments.");

    const payload: Record<string, unknown> = {
      mrNo: mrNo.trim(),
      paymentDate,
      paymentMode,
      installmentMonth: installmentMonth.trim(),
      transactionId: paymentMode === "ONLINE" ? transactionId.trim() : transactionId.trim(),
      referenceNumber: referenceNumber.trim(),
      note: note.trim(),
      course: course.trim(),
      admissionFee: admission,
      installmentFee: installment,
      otherFees: {
        ...othersBreakdown,
        legacyOther: legacyOtherAmount,
      },
    };
    await onSave(payload);
  }

  return (
    <div className="id-modal-backdrop">
      <div className="id-modal" style={{ maxWidth: 920, width: "min(96vw, 920px)" }}>
        <div className="erp-card-head">
          <div>
            <h3>Edit Fee Receipt (Section by Section)</h3>
            <p style={{ margin: "4px 0 0", color: "#6b7280", fontSize: 13 }}>
              Student: <b>{studentName || "—"}</b> · Reg. No: <b>{stCode}</b>{row.source ? <> · Source: <b>{row.source}</b></> : null}
            </p>
          </div>
          <button type="button" className="id-modal-close" onClick={onCancel}>×</button>
        </div>

        {(error || localError) && <p className="form-error" role="alert">{localError || error}</p>}

        <div className="fee-entry-section" style={{ marginTop: 8 }}>
          <h3>Section 1 — Receipt &amp; Payment Details</h3>
          <div className="student-form-grid">
            <label className="student-filter-field"><span>MR No.</span><input value={mrNo} onChange={(e) => setMrNo(e.target.value)} /></label>
            <label className="student-filter-field"><span>Date of payment</span><input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} /></label>
            <label className="student-filter-field"><span>Course</span><input value={course} onChange={(e) => setCourse(e.target.value)} /></label>
            <label className="student-filter-field"><span>Payment mode</span>
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                <option value="CASH">CASH</option>
                <option value="ONLINE">ONLINE</option>
              </select>
            </label>
            <label className="student-filter-field"><span>Installment month (optional)</span><input value={installmentMonth} placeholder="e.g. May 2026" onChange={(e) => setInstallmentMonth(e.target.value)} /></label>
          </div>
        </div>

        <div className="fee-entry-section">
          <h3>Main Course Fee <span className="status-pill ok">Deducts from course fee due</span></h3>
          <div className="student-form-grid">
            <label className="student-filter-field"><span>Admission Fees (₹)</span><input type="number" min={0} value={admissionFee} onChange={(e) => setAdmissionFee(e.target.value)} /></label>
            <label className="student-filter-field"><span>Installment (₹)</span><input type="number" min={0} value={installmentFee} onChange={(e) => setInstallmentFee(e.target.value)} /></label>
          </div>
          <div className="fee-due-preview" style={{ marginTop: 8 }}>
            <span>Previous Main Course Fee</span><b>{formatINR(money(initial.admission) + money(initial.installment))}</b>
            <span>New Main Course Fee</span><b className={mainTotal !== (money(initial.admission) + money(initial.installment)) ? "ok" : ""}>{formatINR(mainTotal)}</b>
          </div>
        </div>

        <div className="fee-entry-section">
          <h3>Others Fee <span className="status-pill warn">Never deducts from course fee</span></h3>
          <div className="others-fee-grid">
            {HEADS.map((head) => (
              <label key={head.key} className={enabled[head.key] ? "others-fee-row active" : "others-fee-row"}>
                <input type="checkbox" checked={enabled[head.key]} onChange={(e) => {
                  const checked = e.target.checked;
                  setEnabled((p) => ({ ...p, [head.key]: checked }));
                  if (!checked) setOtherAmounts((p) => ({ ...p, [head.key]: "" }));
                }} />
                <span className="others-fee-label">{head.label}</span>
                <input type="number" min={0} disabled={!enabled[head.key]} value={enabled[head.key] ? otherAmounts[head.key] : ""} placeholder="0" onChange={(e) => setOtherAmounts((p) => ({ ...p, [head.key]: e.target.value }))} />
              </label>
            ))}
            {(initial.legacyOther > 0 || keepLegacyOther) && (
              <label className={keepLegacyOther ? "others-fee-row active" : "others-fee-row"}>
                <input type="checkbox" checked={keepLegacyOther} onChange={(e) => { setKeepLegacyOther(e.target.checked); if (!e.target.checked) setLegacyOther(""); }} />
                <span className="others-fee-label">Other / Legacy Head <small style={{ color: "#b45309" }}>(preserved)</small></span>
                <input type="number" min={0} disabled={!keepLegacyOther} value={keepLegacyOther ? legacyOther : ""} placeholder="0" onChange={(e) => setLegacyOther(e.target.value)} />
              </label>
            )}
          </div>
          <p style={{ margin: "8px 0 0", fontSize: 12, color: "#6b7280" }}>Uncheck a head to remove it from this receipt (amount becomes ₹0). Legacy/imported extra heads are preserved unless you uncheck them.</p>
        </div>

        <div className="fee-entry-section">
          <h3>Section 4 — Reference &amp; Notes</h3>
          <div className="student-form-grid">
            <label className="student-filter-field"><span>Transaction ID / UTR {paymentMode === "ONLINE" ? <b style={{ color: "#b91c1c" }}>*</b> : null}</span>
              <input value={transactionId} onChange={(e) => setTransactionId(e.target.value)} placeholder={paymentMode === "ONLINE" ? "Required for ONLINE" : "Optional"} />
            </label>
            <label className="student-filter-field"><span>Reference</span><input value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} /></label>
            <label className="student-filter-field form-full"><span>Note / details</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          </div>
        </div>

        <div className="fee-summary-bar" style={{ marginTop: 10 }}>
          <div><span>Main Course Fee</span><b>{formatINR(mainTotal)}</b></div>
          <div><span>Others Fee</span><b>{formatINR(othersTotal)}</b></div>
          <div className="fee-summary-grand"><span>Total Receipt</span><b>{formatINR(grandTotal)}</b></div>
          <div><span>Change vs original</span><b style={{ color: diff === 0 ? "#374151" : diff > 0 ? "#047857" : "#b91c1c" }}>{diff > 0 ? "+" : ""}{formatINR(diff)}</b></div>
        </div>

        <div className="form-actions" style={{ marginTop: 12 }}>
          <button type="button" className="primary-action" disabled={busy} onClick={() => void submit()}>{busy ? "Saving…" : "Save changes"}</button>
          <button type="button" className="secondary-action" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
