"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Printer, Save, Search } from "lucide-react";
import StudentFeeReceipt from "@/components/fees/StudentFeeReceipt";
import type { ReceiptCopyMode, StudentFeeReceiptData } from "@/lib/fees/receipt-data";
import { formatINR } from "@/lib/format";

type SearchResult = { stCode: string; name: string; course: string; phone: string };

type OtherFeeKey =
  | "registrationFee"
  | "labCharge"
  | "lateFine"
  | "idCard"
  | "examFee"
  | "kits"
  | "certificateCorrection";

type OtherFees = Record<OtherFeeKey, number>;

type LedgerResponse = {
  ok?: boolean;
  error?: string;
  student?: { name: string; course: string; stCode: string; courseDuration?: string };
  settings?: { lateFineAmountPerMonth: number; lateFineCutoffDay: number };
  ledger?: {
    course: { total: number; payable: number; paid: number; due: number; admissionFeePaid: number; installmentFeePaid: number };
    others: Array<{ key: OtherFeeKey; label: string; assessed: number; waived: number; paid: number; due: number }>;
  };
};

type Props = { initialStCode?: string; initialName?: string; initialCourse?: string; initialCourseDuration?: string; initialTotalFee?: number; initialDueAmount?: number; profileMode?: boolean };

const today = () => {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const value = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
};

const OTHER_HEADS: Array<{ key: OtherFeeKey; label: string }> = [
  { key: "registrationFee", label: "Registration Fee" },
  { key: "labCharge", label: "Lab Charge" },
  { key: "lateFine", label: "Late Fine" },
  { key: "idCard", label: "ID Card" },
  { key: "examFee", label: "Exam Fee" },
  { key: "kits", label: "Kits" },
  { key: "certificateCorrection", label: "Certificate Correction" },
];

const emptyOthers: OtherFees = {
  registrationFee: 0,
  labCharge: 0,
  lateFine: 0,
  idCard: 0,
  examFee: 0,
  kits: 0,
  certificateCorrection: 0,
};

function collectPrintStyles(): string {
  const chunks: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      chunks.push(Array.from(sheet.cssRules).map((rule) => rule.cssText).join("\n"));
    } catch {
      // Cross-origin stylesheets cannot be read; the receipt uses local styles only.
    }
  }
  return chunks.join("\n");
}

export function printFeeReceipt() {
  if (typeof document === "undefined") return;
  const source = document.getElementById("rcld-fee-receipt-print");
  if (!source) {
    window.print();
    return;
  }
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    frame.remove();
    window.print();
    return;
  }
  const printCss = `
    @page{size:A4 portrait;margin:6mm}
    html,body{margin:0;padding:0;background:#fff}
    .sfr-sheet,.sfr-double-wrap{box-shadow:none!important;margin:0 auto!important;width:198mm!important;max-width:198mm!important;break-inside:avoid!important;page-break-inside:avoid!important}
    .sfr-outer{min-height:0!important;max-height:136mm!important}
    .sfr-double-wrap .sfr-outer{max-height:128mm!important}
    .sfr-sheet *,.sfr-double-wrap *{print-color-adjust:exact!important;-webkit-print-color-adjust:exact!important}
  `;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>${collectPrintStyles()}\n${printCss}</style></head><body>${source.outerHTML}</body></html>`);
  doc.close();
  const run = () => {
    try {
      win.focus();
      win.print();
    } finally {
      window.setTimeout(() => frame.remove(), 1500);
    }
  };
  if (doc.readyState === "complete") window.setTimeout(run, 150);
  else win.onload = () => window.setTimeout(run, 150);
}

export default function FeeReceiptWorkspace({ initialStCode = "", initialName = "", initialCourse = "", initialCourseDuration = "", initialTotalFee = 0, initialDueAmount = 0, profileMode = false }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(initialStCode);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selected, setSelected] = useState<SearchResult | null>(initialStCode ? { stCode: initialStCode, name: initialName, course: initialCourse, phone: "" } : null);
  const [receiptNo, setReceiptNo] = useState("");
  const [paymentDate, setPaymentDate] = useState(today());
  const [studentName, setStudentName] = useState(initialName);
  const [course, setCourse] = useState(initialCourse);
  const [courseDuration, setCourseDuration] = useState(initialCourseDuration);
  const [copyMode, setCopyMode] = useState<ReceiptCopyMode>("single");
  const [installmentMonth, setInstallmentMonth] = useState("");
  const [paymentMode, setPaymentMode] = useState("CASH");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [note, setNote] = useState("");
  const [admissionFee, setAdmissionFee] = useState(0);
  const [installmentFee, setInstallmentFee] = useState(0);
  const [otherFees, setOtherFees] = useState<OtherFees>(emptyOthers);
  const [otherEnabled, setOtherEnabled] = useState<Record<OtherFeeKey, boolean>>({
    registrationFee: false,
    labCharge: false,
    lateFine: false,
    idCard: false,
    examFee: false,
    kits: false,
    certificateCorrection: false,
  });
  const [ledger, setLedger] = useState<LedgerResponse>({});
  const [totals, setTotals] = useState({ totalFee: initialTotalFee, dueAmount: initialDueAmount });
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const mainTotal = Number(admissionFee || 0) + Number(installmentFee || 0);
  const othersTotal = OTHER_HEADS.reduce((sum, head) => sum + (otherEnabled[head.key] ? Number(otherFees[head.key] || 0) : 0), 0);
  const grandTotal = mainTotal + othersTotal;
  const courseDue = Number(ledger.ledger?.course.due ?? initialDueAmount ?? 0);

  const loadLedger = useCallback(async (stCode: string) => {
    if (!stCode) return;
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(stCode)}/fee-ledger`, { cache: "no-store" });
      const data = await response.json().catch(() => ({})) as LedgerResponse;
      if (!response.ok || !data.ok) throw new Error(data.error || "LEDGER_LOAD_FAILED");
      setLedger(data);
      setTotals((current) => ({
        totalFee: data.ledger?.course.total || current.totalFee,
        dueAmount: data.ledger?.course.due ?? current.dueAmount,
      }));
      if (data.student?.courseDuration) setCourseDuration(String(data.student.courseDuration));
    } catch {
      setLedger({});
    }
  }, []);

  useEffect(() => {
    if (selected?.stCode) void loadLedger(selected.stCode);
  }, [selected?.stCode, loadLedger]);

  function resetPayment() {
    setAdmissionFee(0);
    setInstallmentFee(0);
    setOtherFees(emptyOthers);
    setOtherEnabled({
      registrationFee: false,
      labCharge: false,
      lateFine: false,
      idCard: false,
      examFee: false,
      kits: false,
      certificateCorrection: false,
    });
    setSaved(false);
  }

  async function search() {
    setMessage("");
    try {
      const response = await fetch(`/api/search/students?q=${encodeURIComponent(query)}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({})) as { results?: SearchResult[]; error?: string };
      if (!response.ok) throw new Error(data.error || "SEARCH_FAILED");
      setResults(data.results ?? []);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "SEARCH_FAILED");
    }
  }

  function choose(result: SearchResult) {
    setSelected(result);
    setStudentName(result.name);
    setCourse(result.course);
    setQuery(result.stCode);
    setResults([]);
    resetPayment();
  }

  function enableHead(key: OtherFeeKey, enabled: boolean) {
    setOtherEnabled((current) => ({ ...current, [key]: enabled }));
    if (!enabled) {
      setOtherFees((current) => ({ ...current, [key]: 0 }));
    } else {
      const due = ledger.ledger?.others.find((head) => head.key === key)?.due ?? 0;
      if (due > 0) {
        setOtherFees((current) => ({ ...current, [key]: due }));
      }
    }
    setSaved(false);
  }

  async function save() {
    if (!selected) { setMessage("SELECT_STUDENT"); return; }
    if (grandTotal <= 0) { setMessage("Enter a Main or Others fee amount before saving."); return; }
    if (paymentMode === "ONLINE" && !transactionId.trim()) { setMessage("Transaction ID / UTR is required for online payments."); return; }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(selected.stCode)}/fees`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "payment",
          receiptNo,
          paymentDate,
          studentName,
          course,
          installmentMonth,
          paymentMode,
          referenceNumber,
          transactionId: paymentMode === "ONLINE" ? transactionId : "",
          note,
          admissionFee: Number(admissionFee || 0),
          installmentFee: Number(installmentFee || 0),
          otherFees: Object.fromEntries(OTHER_HEADS.map((head) => [head.key, otherEnabled[head.key] ? Number(otherFees[head.key] || 0) : 0])),
        }),
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; summary?: { due?: number; totalFee?: number; courseFee?: number } };
      if (!response.ok || !data.ok) throw new Error(data.error || "RECEIPT_SAVE_FAILED");
      setTotals((current) => ({
        totalFee: data.summary?.totalFee ?? current.totalFee,
        dueAmount: data.summary?.due ?? current.dueAmount,
      }));
      await loadLedger(selected.stCode);
      resetPayment();
      setReceiptNo("");
      setTransactionId("");
      setSaved(true);
      setMessage("Receipt saved. Course balance and dues updated live.");
      router.refresh();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "RECEIPT_SAVE_FAILED");
    } finally {
      setBusy(false);
    }
  }

  async function exportPayments() {
    setBusy(true);
    try {
      const params = new URLSearchParams();
      params.set("from", paymentDate);
      params.set("to", paymentDate);
      if (selected?.stCode) params.set("q", selected.stCode);
      if (course) params.set("course", course);
      params.set("mode", paymentMode);

      const response = await fetch(`/api/exports/payment-list?${params.toString()}`, {
        headers: { accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setMessage(payload?.error || "EXPORT_FAILED");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const header = response.headers.get("content-disposition") ?? "";
      const match = header.match(/filename="?([^";]+)"?/i);
      link.download = match ? match[1] : `Student_Payment_List_${paymentDate.replace(/-/g, "-")}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setMessage("EXPORT_FAILED");
    } finally {
      setBusy(false);
    }
  }

  const courseFeeTotal = Number(ledger.ledger?.course.total ?? totals.totalFee ?? 0);
  const coursePaidSoFar = Number(ledger.ledger?.course.paid ?? 0);
  // "Fees Paid Till Date" on a live preview: include what has been saved so far
  // plus the current (unsaved) main-fee entry, so the preview matches what the
  // receipt will show after saving. (Main fee only; Others never reduce course due.)
  const previewPaidTillDate = coursePaidSoFar + mainTotal;
  const previewDue = Math.max(0, courseFeeTotal - previewPaidTillDate);

  const receipt: StudentFeeReceiptData = {
    studentName,
    stCode: selected?.stCode || initialStCode || "",
    courseName: course,
    courseDuration,
    paymentDate,
    receiptNo,
    courseFee: courseFeeTotal,
    feesPaidTillDate: previewPaidTillDate,
    amountDue: previewDue,
    paymentMode,
    transactionId: paymentMode === "ONLINE" ? transactionId : "",
    installmentMonth,
    admissionFee: Number(admissionFee || 0),
    installmentFee: Number(installmentFee || 0),
    registrationFee: otherEnabled.registrationFee ? Number(otherFees.registrationFee || 0) : 0,
    labCharge: otherEnabled.labCharge ? Number(otherFees.labCharge || 0) : 0,
    lateFine: otherEnabled.lateFine ? Number(otherFees.lateFine || 0) : 0,
    idCard: otherEnabled.idCard ? Number(otherFees.idCard || 0) : 0,
    examFee: otherEnabled.examFee ? Number(otherFees.examFee || 0) : 0,
    kits: otherEnabled.kits ? Number(otherFees.kits || 0) : 0,
    certificateCorrection: otherEnabled.certificateCorrection ? Number(otherFees.certificateCorrection || 0) : 0,
    legacyOther: 0,
    totalAmount: grandTotal,
    note,
  };

  return <div className="fee-entry-workspace">
    <div className="fee-entry-controls">
      <div className="erp-card">
        <div className="erp-card-head"><div><h2>{profileMode ? "Fee Receipt" : "Fee Entry"}</h2><p>{profileMode ? "Student details are loaded from this profile. Enter receipt details and print." : "Search by name, registration number, phone or form number."}</p></div></div>
        {!profileMode && <div className="fee-search-row"><input value={query} placeholder="Type a name, registration number, phone or form number" onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") void search(); }} /><button type="button" className="secondary-action" onClick={() => void search()}><Search size={15} /> Find student</button></div>}
        {!profileMode && results.length > 0 && <div className="fee-search-results">{results.map(result => <button type="button" key={result.stCode || result.name} onClick={() => choose(result)}><b>{result.name}</b><span>{result.stCode || "—"} · {result.course || "—"} · {result.phone || "—"}</span></button>)}</div>}
        {selected && <p className="toast-message">Selected: <b>{selected.name}</b> · {selected.stCode}{ledger.ledger ? ` · Course due ${formatINR(ledger.ledger.course.due)}` : ""}</p>}
        <div className="student-form-grid">
          <label>MR No.<input value={receiptNo} onChange={event => { setReceiptNo(event.target.value); setSaved(false); }} /></label>
          <label>Date of payment<input type="date" value={paymentDate} onChange={event => { setPaymentDate(event.target.value); setSaved(false); }} /></label>
          <label>Student name<input value={studentName} onChange={event => setStudentName(event.target.value)} /></label>
          <label>Course<input value={course} onChange={event => setCourse(event.target.value)} /></label>
          <label>Payment mode<select value={paymentMode} onChange={event => { setPaymentMode(event.target.value); setSaved(false); }}><option value="CASH">CASH</option><option value="ONLINE">ONLINE</option></select></label>
          <label>Installment month (optional)<input value={installmentMonth} placeholder="e.g. May 2026" onChange={event => setInstallmentMonth(event.target.value)} /></label>
        </div>

        <div className="fee-entry-section">
          <h3>Main Course Fee <span className="status-pill ok">Deducts from course fee due</span></h3>
          <div className="student-form-grid">
            <label>Admission Fees (₹)<input type="number" min={0} value={admissionFee || ""} onChange={event => { setAdmissionFee(Number(event.target.value)); setSaved(false); }} /></label>
            <label>Installment (₹)<input type="number" min={0} value={installmentFee || ""} onChange={event => { setInstallmentFee(Number(event.target.value)); setSaved(false); }} /></label>
          </div>
          <div className="fee-due-preview">
            <span>Current course fee due</span><b>{formatINR(courseDue)}</b>
            <span>Course fee due after this payment</span><b className={previewDue === 0 ? "ok" : ""}>{formatINR(previewDue)}</b>
          </div>
        </div>

        <div className="fee-entry-section">
          <h3>Others Fee <span className="status-pill warn">Never deducts from course fee</span></h3>
          <div className="others-fee-grid">
            {OTHER_HEADS.map(head => {
              const due = ledger.ledger?.others.find(item => item.key === head.key)?.due ?? 0;
              return <label key={head.key} className={otherEnabled[head.key] ? "others-fee-row active" : "others-fee-row"}>
                <input type="checkbox" checked={otherEnabled[head.key]} onChange={event => enableHead(head.key, event.target.checked)} />
                <span className="others-fee-label">{head.label}{due > 0 && <small>Due {formatINR(due)}</small>}</span>
                <input type="number" min={0} value={otherEnabled[head.key] ? otherFees[head.key] || "" : ""} disabled={!otherEnabled[head.key]} placeholder="0" onChange={event => { setOtherFees({ ...otherFees, [head.key]: Number(event.target.value) }); setSaved(false); }} />
              </label>;
            })}
          </div>
        </div>

        <div className="student-form-grid">
          <label>Transaction ID / UTR<input value={transactionId} disabled={paymentMode !== "ONLINE"} placeholder={paymentMode === "ONLINE" ? "UPI / bank reference" : "Cash payment"} onChange={event => { setTransactionId(event.target.value); setSaved(false); }} /></label>
          <label>Reference<input value={referenceNumber} onChange={event => setReferenceNumber(event.target.value)} /></label>
          <label>Note / details<input value={note} onChange={event => setNote(event.target.value)} /></label>
        </div>

        <div className="fee-summary-bar">
          <div><span>Main Course Fee (deductible)</span><b>{formatINR(mainTotal)}</b></div>
          <div><span>Others Fee (non-deductible)</span><b>{formatINR(othersTotal)}</b></div>
          <div className="fee-summary-grand"><span>Grand Total Receipt Amount</span><b>{formatINR(grandTotal)}</b></div>
        </div>
        {message && <p className={/saved/i.test(message) ? "toast-message" : "form-error"}>{message}</p>}
        <div className="form-actions"><button type="button" className="primary-action" disabled={busy} onClick={() => void save()}><Save size={15} /> {saved ? "Receipt saved" : "Save receipt"}</button><button type="button" className="secondary-action" onClick={printFeeReceipt}><Printer size={15} /> Print Receipt (Half-A4)</button><button type="button" className="secondary-action" disabled={busy} onClick={() => void exportPayments()}>{busy ? "Exporting…" : <><Download size={15} /> Export Excel</>}</button></div>
      </div>
    </div>
    <div className="fee-entry-preview">
      <div className="fee-receipt-preview-head">
        <span className="eyebrow">LIVE PREVIEW · HALF-A4 (210 × 148 mm)</span>
        <div className="fee-receipt-copy-toggle print:hidden">
          <label className={copyMode === "single" ? "active" : ""}><input type="radio" name="copyMode" checked={copyMode === "single"} onChange={() => setCopyMode("single")} /> Single Copy (Half-A4)</label>
          <label className={copyMode === "double" ? "active" : ""}><input type="radio" name="copyMode" checked={copyMode === "double"} onChange={() => setCopyMode("double")} /> 2-Up (Student + Office on A4)</label>
        </div>
      </div>
      <StudentFeeReceipt data={receipt} mode={copyMode} />
    </div>
  </div>;
}
