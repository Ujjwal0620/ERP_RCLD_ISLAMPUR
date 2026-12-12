"use client";

import { useEffect, useMemo, useState } from "react";
import { istDateKey } from "@/lib/ist-date";
import { printSynopticReport } from "@/features/reports/printSynopticReport";
import type { SynopticReport, SynopticRow, SynopticSection } from "@/lib/reports/synoptic-report";

type Mode = "daily" | "monthly" | "yearly";

type TargetsResponse = {
  ok: boolean;
  targets: SynopticReport["targets"];
  error?: string;
};

type ReportResponse = {
  ok: boolean;
  report: SynopticReport;
  error?: string;
};

const rs = (v: number) => {
  const n = Math.round(Number(v || 0));
  return n === 0 ? "Rs. —" : `Rs. ${n.toLocaleString("en-IN")}`;
};
const pct = (v: number) => `${Math.round(Number(v || 0))}%`;

function monthNow() {
  return istDateKey(new Date()).slice(0, 7);
}
function yearNow() {
  return istDateKey(new Date()).slice(0, 4);
}

function SectionRows({ section }: { section: SynopticSection }) {
  return (
    <>
      <tr className="section-band"><td colSpan={23}>{section.title}</td></tr>
      {section.rows.map((row) => <RowLine key={row.key} row={row} kind="normal" />)}
      {section.total ? <RowLine row={section.total} kind={section.key === "office" ? "total" : "total"} /> : null}
      {section.cumTotal ? <RowLine row={section.cumTotal} kind="cum" /> : null}
      {!section.rows.length && <tr><td colSpan={23} className="empty">No rows for selected filters.</td></tr>}
    </>
  );
}

function FragmentHeads({ cls }: { cls: string }) {
  return (
    <>
      <th className={cls}>No. of Targeted Students</th>
      <th className={cls}>Targeted Amount</th>
      <th className={cls}>No. of Non-Targeted Students</th>
      <th className={cls}>Non-Targeted Amount</th>
      <th className={cls}>Total Students</th>
      <th className={cls}>Total Amount</th>
    </>
  );
}

function RowLine({ row, kind }: { row: SynopticRow; kind: "normal" | "total" | "cum" | "gross" }) {
  const isData = kind === "normal";
  return (
    <tr className={kind}>
      <td className={`c sl ${isData ? "sl-red" : ""}`}>{row.sl ?? ""}</td>
      <td className="name sticky-name">{row.label}</td>
      <td className="c">{row.target.targetedStudents || (isData ? "" : 0)}</td>
      <td className="r">{rs(row.target.targetedAmount)}</td>
      <td className="c">{row.target.nonTargetedStudents || (isData ? "" : 0)}</td>
      <td className="r">{rs(row.target.nonTargetedAmount)}</td>
      <td className="c strong tint-blue">{row.target.totalStudents || (isData ? "" : 0)}</td>
      <td className="r strong tint-blue">{rs(row.target.totalAmount)}</td>

      <td className="c">{row.today.targetedStudents || (isData ? "" : 0)}</td>
      <td className="r">{rs(row.today.targetedAmount)}</td>
      <td className="c">{row.today.nonTargetedStudents || (isData ? "" : 0)}</td>
      <td className="r">{rs(row.today.nonTargetedAmount)}</td>
      <td className="c strong tint-green">{row.today.totalStudents || (isData ? "" : 0)}</td>
      <td className="r strong tint-green">{rs(row.today.totalAmount)}</td>

      <td className="c">{row.totalCollection.targetedStudents || (isData ? "" : 0)}</td>
      <td className="r">{rs(row.totalCollection.targetedAmount)}</td>
      <td className="c">{row.totalCollection.nonTargetedStudents || (isData ? "" : 0)}</td>
      <td className="r">{rs(row.totalCollection.nonTargetedAmount)}</td>
      <td className="c strong tint-rose">{row.totalCollection.totalStudents || (isData ? "" : 0)}</td>
      <td className="r strong tint-rose">{rs(row.totalCollection.totalAmount)}</td>

      <td className="c pct tint-peri">{pct(row.paidStudentPct)}</td>
      <td className="c pct tint-peri">{pct(row.paidAmountPct)}</td>
      <td className="r due tint-peach">{rs(row.dueAmount)}</td>
    </tr>
  );
}

export default function SynopticReportClient() {
  const [mode, setMode] = useState<Mode>("monthly");
  const [date, setDate] = useState(istDateKey(new Date()));
  const [month, setMonth] = useState(monthNow());
  const [year, setYear] = useState(yearNow());
  const [asOfDate, setAsOfDate] = useState(istDateKey(new Date()));
  const [batchType, setBatchType] = useState<"all" | "diploma" | "coding">("all");
  const [faculty, setFaculty] = useState("");
  const [report, setReport] = useState<SynopticReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [targets, setTargets] = useState<SynopticReport["targets"] | null>(null);
  const [showTargets, setShowTargets] = useState(false);
  const [savingTargets, setSavingTargets] = useState(false);

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set("mode", mode);
    if (mode === "daily") sp.set("date", date);
    if (mode === "monthly") { sp.set("month", month); sp.set("asOfDate", asOfDate); }
    if (mode === "yearly") { sp.set("year", year); sp.set("asOfDate", asOfDate); }
    if (mode !== "yearly") sp.set("month", month); // office targets/month labels
    sp.set("batchType", batchType);
    if (faculty) sp.set("faculty", faculty);
    return sp.toString();
  }, [mode, date, month, year, asOfDate, batchType, faculty]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/reports/synoptic?${query}`, { cache: "no-store" });
      const data = (await res.json()) as ReportResponse;
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load report");
      setReport(data.report);
      setTargets(data.report.targets);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load report");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [query]);

  async function saveTargets(copyPrevious = false) {
    if (!targets) return;
    setSavingTargets(true);
    try {
      const res = await fetch("/api/reports/synoptic/targets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, heads: targets.heads, copyPrevious }),
      });
      const data = (await res.json()) as TargetsResponse;
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to save targets");
      setTargets(data.targets);
      await load();
      if (copyPrevious) setShowTargets(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save targets");
    } finally {
      setSavingTargets(false);
    }
  }

  function exportExcel() {
    window.open(`/api/reports/synoptic/export?${query}`, "_blank");
  }

  const r = report;
  return (
    <div className="synoptic-page">
      <div className="synoptic-toolbar">
        <div>
          <div className="eyebrow">REPORTS / LIVE</div>
          <h1 className="synoptic-title">Synoptic Report of Student Collection Target</h1>
          <p className="synoptic-sub">Live read-only report from student, batch, faculty and fee receipt records. Office targets are editable; collections auto-calculate.</p>
        </div>
        <div className="synoptic-actions">
          <button className="btn" onClick={() => setShowTargets(true)}>Set Office Targets</button>
          <button className="btn" onClick={exportExcel} disabled={!r}>Export Excel</button>
          <button className="btn primary" onClick={() => r && printSynopticReport(r)} disabled={!r}>Print A4 Landscape</button>
        </div>
      </div>

      <div className="synoptic-filters">
        <label>Mode
          <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
            <option value="daily">Daily</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
        {mode === "daily" && <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>}
        {mode !== "yearly" && <label>Month<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>}
        {mode === "yearly" && <label>Year<input type="number" min={2020} max={2100} value={year} onChange={(e) => setYear(e.target.value)} /></label>}
        {mode !== "daily" && <label>Today&apos;s Date (in period)<input type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} /></label>}
        <label>Batch Type
          <select value={batchType} onChange={(e) => setBatchType(e.target.value as "all" | "diploma" | "coding")}>
            <option value="all">All</option>
            <option value="diploma">Diploma</option>
            <option value="coding">Coding / School</option>
          </select>
        </label>
        <label>Faculty
          <select value={faculty} onChange={(e) => setFaculty(e.target.value)}>
            <option value="">All faculties</option>
            {(r?.filters.faculties || []).map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <button className="btn" onClick={() => void load()} disabled={loading}>{loading ? "Loading..." : "Refresh"}</button>
      </div>

      {error && <div className="notice error">{error}</div>}
      {loading && !r && <div className="notice">Loading synoptic report...</div>}

      {r && (
        <>
          <div className="synoptic-sheet">
            <div className="synoptic-banner">
              <div className="banner-title">{r.meta.title}</div>
              <div className="banner-date">
                <div className="banner-date-top">{(r.meta.asOfDate || r.meta.dateKey).split("-").reverse().join("-")}</div>
                <div className="banner-date-day">{r.meta.mode === "daily" ? `Day ${Number((r.meta.asOfDate || r.meta.dateKey).slice(8, 10))}` : ((r.meta.asOfDate || "").slice(8,10) || r.meta.dayLabel)}</div>
              </div>
            </div>

            <div className="synoptic-table-wrap">
              <table className="synoptic-table">
                <thead>
                  <tr className="group-head">
                    <th colSpan={2} className="g-dark">NAME OF FACULTY</th>
                    <th colSpan={6} className="g-blue">{r.meta.mode === "yearly" ? "YEARLY TARGET" : "MONTHLY TARGET"}</th>
                    <th colSpan={6} className="g-green">TODAY&apos;S COLLECTION</th>
                    <th colSpan={6} className="g-amber">TOTAL COLLECTION</th>
                    <th colSpan={3} className="g-blue">PERCENTAGE</th>
                  </tr>
                  <tr className="sub-head">
                    <th className="g-dark">SL.</th>
                    <th className="g-dark left sticky-name">NAME OF FACULTY</th>
                    {Array.from({ length: 3 }).map((_, groupIdx) => (
                      <FragmentHeads key={groupIdx} cls={groupIdx === 0 ? "g-blue" : groupIdx === 1 ? "g-green" : "g-amber"} />
                    ))}
                    <th className="g-blue">(%) Paid Student</th>
                    <th className="g-blue">(%) Paid Amount</th>
                    <th className="g-blue">Due Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <SectionRows section={r.sections.diploma} />
                  <SectionRows section={r.sections.coding} />
                  <SectionRows section={r.sections.totalStudent} />
                  <SectionRows section={r.sections.office} />
                  <RowLine row={r.grandTotal} kind="gross" />
                </tbody>
              </table>
            </div>
          </div>

          <div className="recon-grid">
            <div className="recon-card navy">
              <div className="recon-label">{r.meta.dateKey.split("-").reverse().join("-")}</div>
              <div className="recon-value">{rs(r.reconciliation.grossTotalCollection)}</div>
              <div className="recon-foot">TODAY&apos;S COLLECTION IN HAND: {rs(r.reconciliation.grossTodayCollection)}</div>
            </div>
            <div className="recon-card tan">
              <div className="recon-label">Grand Total</div>
              <div className="recon-value">{rs(r.reconciliation.grandTotal)}</div>
            </div>
            <div className="recon-card navy">
              <div className="recon-label">Other Collection</div>
              <div className="recon-value">{rs(r.reconciliation.otherCollection)}</div>
              <div className="recon-foot">All INSTITUTE_EXTRA fees</div>
            </div>
            <div className="recon-card">
              <div className="recon-label">Net Student Collection</div>
              <div className="recon-value">{rs(r.reconciliation.netStudentCollection)}</div>
              <div className="recon-foot">Grand Total - Other Collection</div>
            </div>
            <div className="recon-card">
              <div className="recon-label">Tally</div>
              <div className="recon-value">{rs(r.reconciliation.tally)}</div>
              <div className="recon-foot">Direct course/admission receipts</div>
            </div>
            <div className={`recon-card ${r.reconciliation.balanced ? "good" : "bad"}`}>
              <div className="recon-label">Difference</div>
              <div className="recon-value">{r.reconciliation.balanced ? "Rs. 0 (Balanced)" : rs(r.reconciliation.difference)}</div>
              <div className="recon-foot">{r.reconciliation.balanced ? "Net Student Collection matches Tally" : "Needs audit (uncategorized receipt?)"}</div>
            </div>
          </div>
        </>
      )}

      {showTargets && targets && (
        <div className="modal-backdrop" onClick={() => setShowTargets(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h2>Set Office Targets</h2>
                <p>Monthly targets for {month}. Today&apos;s/Total collections auto-calculate from receipts.</p>
              </div>
              <button className="btn" onClick={() => void saveTargets(true)} disabled={savingTargets}>Copy Previous Month Targets</button>
            </div>
            <div className="target-grid target-grid-head">
              <span>Office Head</span><span>Targeted Students</span><span>Targeted Amount</span><span>Non-Targeted Students</span><span>Non-Targeted Amount</span>
            </div>
            {targets.heads.map((head, idx) => (
              <div className="target-grid" key={head.key}>
                <span className="target-name">{head.label}</span>
                <input type="number" min={0} value={head.targetedStudents} onChange={(e) => {
                  const next = [...targets.heads]; next[idx] = { ...next[idx], targetedStudents: Number(e.target.value || 0) }; setTargets({ ...targets, heads: next });
                }} />
                <input type="number" min={0} value={head.targetedAmount} onChange={(e) => {
                  const next = [...targets.heads]; next[idx] = { ...next[idx], targetedAmount: Number(e.target.value || 0) }; setTargets({ ...targets, heads: next });
                }} />
                <input type="number" min={0} value={head.nonTargetedStudents} onChange={(e) => {
                  const next = [...targets.heads]; next[idx] = { ...next[idx], nonTargetedStudents: Number(e.target.value || 0) }; setTargets({ ...targets, heads: next });
                }} />
                <input type="number" min={0} value={head.nonTargetedAmount} onChange={(e) => {
                  const next = [...targets.heads]; next[idx] = { ...next[idx], nonTargetedAmount: Number(e.target.value || 0) }; setTargets({ ...targets, heads: next });
                }} />
              </div>
            ))}
            <div className="modal-actions">
              <button className="btn" onClick={() => setShowTargets(false)}>Cancel</button>
              <button className="btn primary" onClick={() => void saveTargets(false)} disabled={savingTargets}>{savingTargets ? "Saving..." : "Save Targets"}</button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .synoptic-page { display:flex; flex-direction:column; gap:16px; }
        .synoptic-toolbar { display:flex; justify-content:space-between; gap:16px; align-items:flex-start; flex-wrap:wrap; }
        .eyebrow { font-size:12px; font-weight:700; color:#2563eb; letter-spacing:.08em; }
        .synoptic-title { margin:4px 0; font-size:28px; color:#0f172a; }
        .synoptic-sub { margin:0; color:#475569; max-width:820px; }
        .synoptic-actions { display:flex; gap:8px; flex-wrap:wrap; }
        .btn { border:1px solid #cbd5e1; background:#fff; color:#0f172a; padding:10px 14px; border-radius:10px; font-weight:600; cursor:pointer; }
        .btn.primary { background:#b91c1c; border-color:#b91c1c; color:#fff; }
        .btn:disabled { opacity:.6; cursor:not-allowed; }
        .synoptic-filters { display:flex; gap:12px; flex-wrap:wrap; align-items:end; background:#fff; border:1px solid #e2e8f0; border-radius:14px; padding:14px; }
        .synoptic-filters label { display:flex; flex-direction:column; gap:6px; font-size:12px; font-weight:700; color:#334155; }
        .synoptic-filters select, .synoptic-filters input { min-width:160px; padding:10px 12px; border:1px solid #cbd5e1; border-radius:10px; background:#fff; }
        .notice { padding:12px 14px; border-radius:10px; background:#eff6ff; color:#1d4ed8; }
        .notice.error { background:#fef2f2; color:#b91c1c; }
        .synoptic-sheet { background:#fff; border:1px solid #cbd5e1; border-radius:12px; overflow:hidden; }
        .synoptic-banner { display:flex; justify-content:space-between; align-items:stretch; background:#b91c1c; color:#fff; }
        .banner-title { padding:14px 18px; font-size:22px; font-weight:800; flex:1; text-align:center; letter-spacing:.2px; }
        .banner-date { min-width:150px; border-left:2px solid rgba(255,255,255,.55); display:flex; flex-direction:column; justify-content:stretch; }
        .banner-date-top { background:#b91c1c; padding:10px 12px; text-align:center; font-weight:800; font-size:14px; border-bottom:1px solid rgba(255,255,255,.35); }
        .banner-date-day { background:#fef3c7; color:#78350f; padding:10px 12px; text-align:center; font-weight:800; font-size:18px; flex:1; display:flex; align-items:center; justify-content:center; }
        .synoptic-table-wrap { overflow:auto; }
        .synoptic-table { width:100%; border-collapse:collapse; min-width:1750px; font-size:11px; }
        .synoptic-table th, .synoptic-table td { border:1px solid #475569; padding:4px 6px; vertical-align:middle; }
        .synoptic-table th { color:#fff; font-size:10px; font-weight:800; line-height:1.15; }
        .sub-head th { font-size:9.5px; line-height:1.15; padding:4px 3px; }
        .g-dark { background:#8b2d2d; color:#fff; }
        .g-blue { background:#1e5aa8; color:#fff; }
        .g-green { background:#2e7d32; color:#fff; }
        .g-amber { background:#b45309; color:#fff; }
        .left { text-align:left; }
        .c { text-align:center; font-variant-numeric:tabular-nums; }
        .r { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
        .name { font-weight:700; min-width:210px; text-align:left; background:#f8fafc; }
        .sticky-name { position:sticky; left:0; z-index:1; }
        thead .sticky-name { z-index:3; }
        .sl { width:34px; font-weight:800; }
        .sl-red { background:#b91c1c; color:#fff; }
        .strong { font-weight:700; }
        .tint-blue { background:#dbeafe !important; }
        .tint-green { background:#dcfce7 !important; }
        .tint-rose { background:#fce7f3 !important; }
        .tint-peri { background:#e0e7ff !important; }
        .tint-peach { background:#ffedd5 !important; }
        .pct { font-weight:700; color:#1e3a8a; }
        .due { font-weight:800; color:#9a3412; }
        .section-band td { background:#d9ead3; color:#14532d; font-weight:800; font-size:12px; padding:7px 10px; text-align:center; letter-spacing:.02em; }
        tr.total td { background:#1d4e6e; color:#fff; font-weight:800; }
        tr.total .name, tr.total .sticky-name { background:#1d4e6e; color:#fff; }
        tr.cum td { background:#7dd3fc; color:#0f172a; font-weight:800; }
        tr.cum .name, tr.cum .sticky-name { background:#7dd3fc; color:#0f172a; }
        tr.gross td { background:#f59e0b; color:#1f2937; font-weight:900; }
        tr.gross .name, tr.gross .sticky-name { background:#f59e0b; color:#1f2937; }
        tr.total .tint-blue, tr.total .tint-green, tr.total .tint-rose, tr.total .tint-peri, tr.total .tint-peach,
        tr.cum .tint-blue, tr.cum .tint-green, tr.cum .tint-rose, tr.cum .tint-peri, tr.cum .tint-peach,
        tr.gross .tint-blue, tr.gross .tint-green, tr.gross .tint-rose, tr.gross .tint-peri, tr.gross .tint-peach { background:transparent !important; color:inherit; }
        tr.total .pct, tr.total .due, tr.cum .pct, tr.cum .due, tr.gross .pct, tr.gross .due { color:inherit; }
        .empty { padding:18px; text-align:center; color:#64748b; }
        .recon-grid { display:grid; grid-template-columns: repeat(6, minmax(0,1fr)); gap:12px; }
        .recon-card { background:#fff; border:1px solid #cbd5e1; border-radius:12px; padding:14px; min-height:110px; }
        .recon-card.navy { background:#0b1f52; color:#fff; border-color:#0b1f52; }
        .recon-card.tan { background:#e2b07e; color:#3f2a00; border-color:#e2b07e; }
        .recon-card.good { background:#dcfce7; color:#166534; border-color:#86efac; }
        .recon-card.bad { background:#fee2e2; color:#b91c1c; border-color:#fca5a5; }
        .recon-label { font-size:12px; font-weight:700; opacity:.9; }
        .recon-value { margin-top:8px; font-size:24px; font-weight:800; }
        .recon-foot { margin-top:8px; font-size:11px; line-height:1.35; opacity:.9; }
        .modal-backdrop { position:fixed; inset:0; background:rgba(15,23,42,.45); display:flex; align-items:center; justify-content:center; padding:20px; z-index:100; }
        .modal { background:#fff; border-radius:16px; max-width:1100px; width:100%; max-height:90vh; overflow:auto; padding:20px; }
        .modal-head { display:flex; justify-content:space-between; gap:16px; align-items:flex-start; margin-bottom:14px; }
        .modal-head h2 { margin:0; } .modal-head p { margin:4px 0 0; color:#475569; }
        .target-grid { display:grid; grid-template-columns: 1.4fr repeat(4, 1fr); gap:10px; align-items:center; padding:8px 0; border-bottom:1px solid #e2e8f0; }
        .target-grid-head { font-size:12px; font-weight:800; color:#334155; }
        .target-name { font-weight:700; color:#0f172a; }
        .target-grid input { width:100%; padding:10px; border:1px solid #cbd5e1; border-radius:8px; }
        .modal-actions { display:flex; justify-content:flex-end; gap:10px; margin-top:16px; }
        @media (max-width: 1200px) { .recon-grid { grid-template-columns: repeat(2, minmax(0,1fr)); } }
        @media (max-width: 700px) { .recon-grid { grid-template-columns: 1fr; } .target-grid { grid-template-columns: 1fr; } .banner-title { font-size:18px; } }
      `}</style>
    </div>
  );
}
