"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Printer, Save, Search, Wand2 } from "lucide-react";
import FeeReceiptSheet, { type FeeReceiptData, type FeeReceiptBreakup } from "@/components/students/FeeReceiptSheet";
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

type LateFineMonth = {
  monthKey: string;
  label: string;
  amount: number;
  waived: number;
  paid: number;
  due: number;
  status: "Paid" | "Waived" | "Unpaid";
};

type LedgerResponse = {
  ok?: boolean;
  error?: string;
  student?: { name: string; course: string; stCode: string };
  settings?: { lateFineAmountPerMonth: number; lateFineCutoffDay: number };
  ledger?: {
    course: { total: number; payable: number; paid: number; due: number; admissionFeePaid: number; installmentFeePaid: number };
    others: Array<{ key: OtherFeeKey; label: string; assessed: number; waived: number; paid: number; due: number }>;
    lateFine: { months: LateFineMonth[]; totalDue: number; unpaidMonths: number };
  };
};

type Props = { initialStCode?: string; initialName?: string; initialCourse?: string; initialTotalFee?: number; initialDueAmount?: number; profileMode?: boolean };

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
    @page{size:A4 portrait;margin:5mm}
    html,body{margin:0;padding:0;background:#fff}
    .rcld-fee-sheet{box-shadow:none!important;margin:0 auto!important;width:198mm!important;max-width:198mm!important;min-height:0!important;border-width:1px!important;break-inside:avoid!important;page-break-inside:avoid!important;font-size:10px!important}
    .rcld-fee-sheet *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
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

export default function FeeReceiptWorkspace({ initialStCode = "", initialName = "", initialCourse = "", initialTotalFee = 0, initialDueAmount = 0, profileMode = false }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(initialStCode);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selected, setSelected] = useState<SearchResult | null>(initialStCode ? { stCode: initialStCode, name: initialName, course: initialCourse, phone: "" } : null);
  const [receiptNo, setReceiptNo] = useState("");
  const [paymentDate, setPaymentDate] = useState(today());
  const [studentName, setStudentName] = useState(initialName);
  const [course, setCourse] = useState(initialCourse);
  const [installmentMonth, setInstallmentMonth] = useState("");
  const [paymentMode, setPaymentMode] = useState("CASH");
  const [referenceNumber, setReferenceNumber] = useState("");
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
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [ledger, setLedger] = useState<LedgerResponse>({});
  const [totals, setTotals] = useState({ totalFee: initialTotalFee, dueAmount: initialDueAmount });
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const mainTotal = Number(admissionFee || 0) + Number(installmentFee || 0);
  const othersTotal = OTHER_HEADS.reduce((sum, head) => sum + (otherEnabled[head.key] ? Number(otherFees[head.key] || 0) : 0), 0);
  const grandTotal = mainTotal + othersTotal;
  const courseDue = Number(ledger.ledger?.course.due ?? initialDueAmount ?? 0);
  const dueAfter = Math.max(0, courseDue - mainTotal);
  const pendingMonths = (ledger.ledger?.lateFine.months ?? []).filter((month) => month.status === "Unpaid" && month.due > 0);
  const settings = ledger.settings ?? { lateFineAmountPerMonth: 50, lateFineCutoffDay: 10 };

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
    setSelectedMonths([]);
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
      if (key === "lateFine") setSelectedMonths([]);
    } else {
      const due = ledger.ledger?.others.find((head) => head.key === key)?.due ?? 0;
      if (key === "lateFine") {
        if (pendingMonths.length) {
          setSelectedMonths(pendingMonths.map((month) => month.monthKey));
          setOtherFees((current) => ({ ...current, lateFine: pendingMonths.reduce((sum, month) => sum + month.due, 0) }));
        }
      } else if (due > 0) {
        setOtherFees((current) => ({ ...current, [key]: due }));
      }
    }
    setSaved(false);
  }

  function toggleMonth(monthKey: string) {
    const month = pendingMonths.find((item) => item.monthKey === monthKey);
    if (!month) return;
    const next = selectedMonths.includes(monthKey)
      ? selectedMonths.filter((item) => item !== monthKey)
      : [...selectedMonths, monthKey];
    setSelectedMonths(next);
    const amount = pendingMonths.filter((item) => next.includes(item.monthKey)).reduce((sum, item) => sum + item.due, 0);
    setOtherFees((current) => ({ ...current, lateFine: amount }));
    setOtherEnabled((current) => ({ ...current, lateFine: next.length > 0 }));
    setSaved(false);
  }

  function fillPendingDues() {
    const nextEnabled = { ...otherEnabled };
    const nextFees = { ...otherFees };
    for (const head of ledger.ledger?.others ?? []) {
      if (head.key === "lateFine") continue;
      if (head.due > 0) {
        nextEnabled[head.key] = true;
        nextFees[head.key] = head.due;
      }
    }
    if (pendingMonths.length) {
      nextEnabled.lateFine = true;
      nextFees.lateFine = pendingMonths.reduce((sum, month) => sum + month.due, 0);
      setSelectedMonths(pendingMonths.map((month) => month.monthKey));
    }
    setOtherEnabled(nextEnabled);
    setOtherFees(nextFees);
    setSaved(false);
  }

  async function save() {
    if (!selected) { setMessage("SELECT_STUDENT"); return; }
    if (grandTotal <= 0) { setMessage("Enter a Main or Others fee amount before saving."); return; }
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
          note,
          admissionFee: Number(admissionFee || 0),
          installmentFee: Number(installmentFee || 0),
          otherFees: Object.fromEntries(OTHER_HEADS.map((head) => [head.key, otherEnabled[head.key] ? Number(otherFees[head.key] || 0) : 0])),
          lateFineMonthsPaid: otherEnabled.lateFine ? selectedMonths : [],
        }),
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; summary?: { due?: number; totalFee?: number; courseFee?: number } };
      if (!response.ok || !data.ok) throw new Error(data.error || "RECEIPT_SAVE_FAILED");
      setTotals((current) => ({
        totalFee: data.summary?.totalFee ?? current.totalFee,
        dueAmount: data.summary?.due ?? current.dueAmount,
      }));
      await loadLedger(selected.stCode);
      setSaved(true);
      setMessage("Receipt saved. Course balance and dues updated live.");
      router.refresh();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "RECEIPT_SAVE_FAILED");
    } finally {
      setBusy(false);
    }
  }

  const breakup: FeeReceiptBreakup = {
    admissionFee: Number(admissionFee || 0),
    installment: Number(installmentFee || 0),
    registrationFee: otherEnabled.registrationFee ? Number(otherFees.registrationFee || 0) : 0,
    idCardFee: otherEnabled.idCard ? Number(otherFees.idCard || 0) : 0,
    labCharge: otherEnabled.labCharge ? Number(otherFees.labCharge || 0) : 0,
    lateFine: otherEnabled.lateFine ? Number(otherFees.lateFine || 0) : 0,
    examFee: otherEnabled.examFee ? Number(otherFees.examFee || 0) : 0,
    kits: otherEnabled.kits ? Number(otherFees.kits || 0) : 0,
    certificateCorrection: otherEnabled.certificateCorrection ? Number(otherFees.certificateCorrection || 0) : 0,
    other: 0,
  };

  const receipt: FeeReceiptData = {
    studentName,
    stCode: selected?.stCode || "",
    course,
    receiptNo,
    paymentDate,
    breakup,
    installmentMonth,
    paymentMode,
    referenceNumber,
    note,
    totalFees: totals.totalFee,
    dueAmount: dueAfter,
    courseFeeDue: courseDue,
    courseFeeDueAfter: dueAfter,
    lateFineMonths: selectedMonths,
  };

  return <div className="fee-entry-workspace">
    <div className="fee-entry-controls">
      <div className="erp-card">
        <div className="erp-card-head"><div><h2>{profileMode ? "Fee Receipt" : "Fee Entry"}</h2><p>{profileMode ? "Student details are loaded from this profile. Enter receipt details and print." : "Search by name, Registration No. (St_Code), phone or form number."}</p></div></div>
        {!profileMode && <div className="fee-search-row"><input value={query} placeholder="Type a name, St_Code, phone or form number" onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") void search(); }} /><button type="button" className="secondary-action" onClick={() => void search()}><Search size={15} /> Find student</button></div>}
        {!profileMode && results.length > 0 && <div className="fee-search-results">{results.map(result => <button type="button" key={result.stCode || result.name} onClick={() => choose(result)}><b>{result.name}</b><span>{result.stCode || "—"} · {result.course || "—"} · {result.phone || "—"}</span></button>)}</div>}
        {selected && <p className="toast-message">Selected: <b>{selected.name}</b> · {selected.stCode}{ledger.ledger ? ` · Course due ${formatINR(ledger.ledger.course.due)}` : ""}</p>}
        <div className="student-form-grid">
          <label>MR No.<input value={receiptNo} onChange={event => { setReceiptNo(event.target.value); setSaved(false); }} /></label>
          <label>Date of payment<input type="date" value={paymentDate} onChange={event => { setPaymentDate(event.target.value); setSaved(false); }} /></label>
          <label>Student name<input value={studentName} onChange={event => setStudentName(event.target.value)} /></label>
          <label>Course<input value={course} onChange={event => setCourse(event.target.value)} /></label>
          <label>Payment mode<select value={paymentMode} onChange={event => { setPaymentMode(event.target.value); setSaved(false); }}><option value="CASH">CASH</option><option value="BANK">BANK</option></select></label>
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
            <span>Course fee due after this payment</span><b className={dueAfter === 0 ? "ok" : ""}>{formatINR(dueAfter)}</b>
          </div>
        </div>

        <div className="fee-entry-section">
          <div className="fee-entry-section-head">
            <h3>Others Fee <span className="status-pill warn">Never deducts from course fee</span></h3>
            <button type="button" className="secondary-action" onClick={fillPendingDues} disabled={!selected}><Wand2 size={14} /> Fill pending dues</button>
          </div>
          {pendingMonths.length > 0 && <div className="late-fine-pills">
            <span className="late-fine-pills-label">Pending late fine · ₹{settings.lateFineAmountPerMonth}/month after the {settings.lateFineCutoffDay}th</span>
            {pendingMonths.map(month => <button type="button" key={month.monthKey} className={selectedMonths.includes(month.monthKey) ? "late-fine-pill active" : "late-fine-pill"} onClick={() => toggleMonth(month.monthKey)}>
              {month.label}: {formatINR(month.due)}
            </button>)}
            <span className="late-fine-pills-total">Late fine due {formatINR(ledger.ledger?.lateFine.totalDue ?? 0)}</span>
          </div>}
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
          <label>Reference<input value={referenceNumber} onChange={event => setReferenceNumber(event.target.value)} /></label>
          <label>Note / details<input value={note} onChange={event => setNote(event.target.value)} /></label>
        </div>

        <div className="fee-summary-bar">
          <div><span>Main Course Fee (deductible)</span><b>{formatINR(mainTotal)}</b></div>
          <div><span>Others Fee (non-deductible)</span><b>{formatINR(othersTotal)}</b></div>
          <div className="fee-summary-grand"><span>Grand Total Receipt Amount</span><b>{formatINR(grandTotal)}</b></div>
        </div>
        {message && <p className={/saved/i.test(message) ? "toast-message" : "form-error"}>{message}</p>}
        <div className="form-actions"><button type="button" className="primary-action" disabled={busy} onClick={() => void save()}><Save size={15} /> {saved ? "Receipt saved" : "Save receipt"}</button><button type="button" className="secondary-action" onClick={printFeeReceipt}><Printer size={15} /> Print / Save as PDF</button></div>
      </div>
    </div>
    <div className="fee-entry-preview"><span className="eyebrow">LIVE PREVIEW · FITS HALF A4 (198 × 140 mm)</span><FeeReceiptSheet data={receipt} /></div>
  </div>;
}
