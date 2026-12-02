"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatINR } from "@/lib/format";
import type { StudentFeeLedger } from "@/lib/fees/student-fee-ledger";

type ChargeRow = { id: string; head: string; amount: number; note: string; waived: boolean; waiverReason: string };
type WaiverRow = { id: string; monthKey: string; amount: number; reason: string };

const HEAD_LABELS: Record<string, string> = {
  registrationFee: "REGISTRATION FEE",
  labCharge: "LAB CHARGE",
  lateFine: "LATE FINE",
  idCard: "ID CARD",
  examFee: "EXAM FEE",
  kits: "KITS",
  certificateCorrection: "CERTIFICATE CORRECTION",
};

const CHARGE_HEADS = ["labCharge", "examFee", "kits", "idCard", "registrationFee", "certificateCorrection"] as const;

export default function StudentFeeLedgerPanel({
  stCode,
  initialLedger,
  initialCharges,
  initialWaivers,
  settings,
  canEdit = true,
}: {
  stCode: string;
  initialLedger: StudentFeeLedger;
  initialCharges: ChargeRow[];
  initialWaivers: WaiverRow[];
  settings: { lateFineAmountPerMonth: number; lateFineCutoffDay: number };
  canEdit?: boolean;
}) {
  const router = useRouter();
  const [ledger, setLedger] = useState(initialLedger);
  const [charges, setCharges] = useState(initialCharges);
  const [waivers, setWaivers] = useState(initialWaivers);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [chargeForm, setChargeForm] = useState({ head: "labCharge", amount: "", note: "" });
  const [waiveMonth, setWaiveMonth] = useState<string | null>(null);
  const [waiveReason, setWaiveReason] = useState("");

  async function refresh() {
    const response = await fetch(`/api/students/${encodeURIComponent(stCode)}/fee-ledger`, { cache: "no-store" });
    const data = await response.json().catch(() => ({})) as {
      ok?: boolean;
      ledger?: StudentFeeLedger;
      charges?: ChargeRow[];
      waivers?: WaiverRow[];
      error?: string;
    };
    if (!response.ok || !data.ok) throw new Error(data.error || "FEE_LEDGER_FAILED");
    if (data.ledger) setLedger(data.ledger);
    if (data.charges) setCharges(data.charges);
    if (data.waivers) setWaivers(data.waivers);
  }

  async function action(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setError("");
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(stCode)}/fee-ledger`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || "SAVE_FAILED");
      await refresh();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "SAVE_FAILED");
    } finally {
      setBusy("");
    }
  }

  const hasWaivers = ledger.others.some((head) => head.waived > 0);

  return <section className="fee-ledger-panel">
    <article className="erp-card">
      <div className="erp-card-head">
        <div><h2>Course Fee Ledger</h2><p>Only Admission Fees + Installments reduce the course fee due.</p></div>
        <span className={`status-pill ${ledger.course.status === "Paid" ? "ok" : ledger.course.status === "Partial" ? "warn" : "bad"}`}>{ledger.course.status}</span>
      </div>
      <div className="fee-summary-grid">
        <div><span>Total course fee</span><strong className="tabular-nums">{formatINR(ledger.course.total)}</strong></div>
        <div><span>Admission fees paid</span><strong className="tabular-nums">{formatINR(ledger.course.admissionFeePaid)}</strong></div>
        <div><span>Installments paid</span><strong className="tabular-nums">{formatINR(ledger.course.installmentFeePaid)}</strong></div>
        <div><span>Total course fee paid</span><strong className="tabular-nums">{formatINR(ledger.course.paid)}</strong></div>
        <div><span>Course fee due</span><strong className="tabular-nums">{formatINR(ledger.course.due)}</strong></div>
        {ledger.course.discount > 0 && <div><span>Discount</span><strong className="tabular-nums">{formatINR(ledger.course.discount)}</strong></div>}
      </div>
    </article>

    <article className="erp-card">
      <div className="erp-card-head">
        <div><h2>Others Fee Breakup</h2><p>Assessed / paid / due for every charge head. These never reduce the course balance.</p></div>
        <span className="status-pill warn">Non-deductible</span>
      </div>
      <div className="student-table-wrap"><table className="student-table"><thead><tr><th>Fee head</th><th>Assessed</th><th>Paid</th>{hasWaivers && <th>Waived</th>}<th>Due</th></tr></thead><tbody>
        {ledger.others.map((head) => <tr key={head.key}>
          <td><b>{head.label}</b></td>
          <td className="tabular-nums">{formatINR(head.assessed)}</td>
          <td className="tabular-nums">{formatINR(head.paid)}</td>
          {hasWaivers && <td className="tabular-nums">{formatINR(head.waived)}</td>}
          <td className="tabular-nums">{head.due > 0 ? <b className="fee-due-amount">{formatINR(head.due)}</b> : <span className="status-pill ok">Clear</span>}</td>
        </tr>)}
      </tbody><tfoot><tr><th>Totals</th><th className="tabular-nums">{formatINR(ledger.othersTotals.assessed)}</th><th className="tabular-nums">{formatINR(ledger.othersTotals.paid)}</th>{hasWaivers && <th className="tabular-nums">{formatINR(ledger.othersTotals.waived)}</th>}<th className="tabular-nums">{formatINR(ledger.othersTotals.due)}</th></tr></tfoot></table></div>
      <p className="fee-summary-meta"><span>Late fine rule: ₹{settings.lateFineAmountPerMonth}/month after the {settings.lateFineCutoffDay}th of the month</span></p>
    </article>

    <article className="erp-card">
      <div className="erp-card-head">
        <div><h2>Month-wise Late Fine</h2><p>Oldest overdue month first. Waived months are excluded from the due.</p></div>
        <span className={`status-pill ${ledger.lateFine.totalDue > 0 ? "bad" : "ok"}`}>{ledger.lateFine.unpaidMonths} unpaid month{ledger.lateFine.unpaidMonths === 1 ? "" : "s"}</span>
      </div>
      {ledger.lateFine.months.length === 0 ? <p className="empty-copy">No late fine assessed yet.</p> : <div className="late-fine-list">
        {ledger.lateFine.months.map((month) => <div key={month.monthKey} className={`late-fine-item ${month.status.toLowerCase()}`}>
          <span className="late-fine-month">{month.label}</span>
          <b className="tabular-nums">{formatINR(month.amount)}</b>
          <span className={`status-pill ${month.status === "Paid" ? "ok" : month.status === "Waived" ? "warn" : "bad"}`}>{month.status}</span>
          {month.waived > 0 && <small>Waived {formatINR(month.waived)}</small>}
          {canEdit && month.status === "Unpaid" && <button type="button" className="table-link" onClick={() => { setWaiveMonth(month.monthKey); setWaiveReason(""); }}>Waive</button>}
          {canEdit && month.status === "Waived" && <button type="button" className="table-link" disabled={busy === month.monthKey} onClick={() => void action({ action: "unwaive", monthKey: month.monthKey }, month.monthKey)}>Remove waiver</button>}
        </div>)}
      </div>}
      {waiveMonth && <div className="late-fine-waive-form">
        <label>Reason for waiving {ledger.lateFine.months.find((month) => month.monthKey === waiveMonth)?.label}<input value={waiveReason} onChange={(event) => setWaiveReason(event.target.value)} placeholder="Approved by management" /></label>
        <button type="button" className="primary-action" disabled={busy === waiveMonth || !waiveReason.trim()} onClick={() => { void action({ action: "waive", monthKey: waiveMonth, amount: settings.lateFineAmountPerMonth, reason: waiveReason.trim() }, waiveMonth); setWaiveMonth(null); }}>Confirm waiver</button>
        <button type="button" className="secondary-action" onClick={() => setWaiveMonth(null)}>Cancel</button>
      </div>}
      <div className="fee-summary-grid">
        <div><span>Assessed</span><strong className="tabular-nums">{formatINR(ledger.lateFine.totalAssessed)}</strong></div>
        <div><span>Waived</span><strong className="tabular-nums">{formatINR(ledger.lateFine.totalWaived)}</strong></div>
        <div><span>Paid</span><strong className="tabular-nums">{formatINR(ledger.lateFine.totalPaid)}</strong></div>
        <div><span>Late fine due</span><strong className="tabular-nums">{formatINR(ledger.lateFine.totalDue)}</strong></div>
      </div>
    </article>

    <article className="erp-card">
      <div className="erp-card-head"><div><h2>Assigned Others Dues</h2><p>Add or waive Lab Charge, Exam Fee, Kits, ID Card, Registration and Certificate Correction dues.</p></div></div>
      {canEdit && <div className="assigned-charge-form">
        <label>Fee head<select value={chargeForm.head} onChange={(event) => setChargeForm({ ...chargeForm, head: event.target.value })}>{CHARGE_HEADS.map((head) => <option key={head} value={head}>{HEAD_LABELS[head]}</option>)}</select></label>
        <label>Amount (₹)<input type="number" min={0} value={chargeForm.amount} onChange={(event) => setChargeForm({ ...chargeForm, amount: event.target.value })} /></label>
        <label>Note<input value={chargeForm.note} onChange={(event) => setChargeForm({ ...chargeForm, note: event.target.value })} placeholder="Optional remark" /></label>
        <button type="button" className="primary-action" disabled={busy === "charge" || Number(chargeForm.amount) <= 0} onClick={() => { void action({ action: "charge", head: chargeForm.head, amount: Number(chargeForm.amount), note: chargeForm.note }, "charge"); setChargeForm({ head: "labCharge", amount: "", note: "" }); }}>Assign due</button>
      </div>}
      {charges.length === 0 ? <p className="empty-copy">No staff-assigned others dues.</p> : <div className="student-table-wrap"><table className="student-table"><thead><tr><th>Fee head</th><th>Amount</th><th>Note</th><th>Status</th>{canEdit && <th>Actions</th>}</tr></thead><tbody>
        {charges.map((charge) => <tr key={charge.id}>
          <td><b>{HEAD_LABELS[charge.head] ?? charge.head}</b></td>
          <td className="tabular-nums">{formatINR(charge.amount)}</td>
          <td>{charge.note || charge.waiverReason || "—"}</td>
          <td>{charge.waived ? <span className="status-pill warn">Waived</span> : <span className="status-pill bad">Due</span>}</td>
          {canEdit && <td><div className="id-row-action">
            <button type="button" className="table-link" disabled={busy === charge.id} onClick={() => void action({ action: "charge-waive", chargeId: charge.id, waived: !charge.waived }, charge.id)}>{charge.waived ? "Restore" : "Waive"}</button>
            <button type="button" className="table-link" disabled={busy === charge.id} onClick={() => void action({ action: "charge-delete", chargeId: charge.id }, charge.id)}>Delete</button>
          </div></td>}
        </tr>)}
      </tbody></table></div>}
      {waivers.length > 0 && <p className="fee-summary-meta">{waivers.map((waiver) => <span key={waiver.id}>{waiver.monthKey}: {formatINR(waiver.amount)} — {waiver.reason}</span>)}</p>}
    </article>

    {error && <p className="form-error">{error}</p>}
  </section>;
}
