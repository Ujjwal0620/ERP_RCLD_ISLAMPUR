"use client";
import { useEffect, useState } from "react";
import { LogIn, LogOut, PauseCircle, PlayCircle, RefreshCw, CalendarDays } from "lucide-react";

type AttendanceRecord = {
  _id?: string;
  punchIn?: string | null;
  punchOut?: string | null;
  status?: string;
  breaks?: { start?: string; end?: string; minutes?: number }[];
  outTimes?: { start?: string; end?: string; minutes?: number; reason?: string; type?: string }[];
  workMinutes?: number;
  totalMinutes?: number;
  date?: string;
  remarks?: string;
};

const localDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const time = (x?: string | null) => x ? new Date(x).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—";
const duration = (n?: number) => { const v = Math.max(0, Number(n || 0)); return `${Math.floor(v / 60)}h ${String(v % 60).padStart(2, "0")}m`; };

export default function MyAttendancePage() {
  const [date, setDate] = useState(localDate());
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const [record, setRecord] = useState<AttendanceRecord | null>(null);
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [outType, setOutType] = useState<"Personal" | "Official">("Personal");

  async function load() {
    setLoading(true);
    try {
      const [r1, r2] = await Promise.all([
        fetch(`/api/employee-attendance?date=${date}`, { cache: "no-store" }),
        fetch(`/api/employee-attendance?history=1&month=${month}`, { cache: "no-store" }),
      ]);
      const d1 = await r1.json();
      const d2 = await r2.json();
      if (!r1.ok) throw new Error(d1.error || "Unable to load attendance.");
      setRecord(d1.record || null);
      setHistory(Array.isArray(d2.history) ? d2.history : []);
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : "Unable to load attendance.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, [date, month]);

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true); setMessage("");
    try {
      const res = await fetch("/api/employee-attendance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, date, ...extra }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed.");
      setMessage("Attendance updated.");
      setReason("");
      await load();
    } catch (e: unknown) { setMessage((e instanceof Error ? e.message : String(e)) || "Action failed."); } finally { setBusy(false); }
  }

  const hasOpenBreak = (record?.breaks || []).some((b) => b.start && !b.end);
  const hasOpenOut = (record?.outTimes || []).some((o) => o.start && !o.end);

  return <div style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">MY ATTENDANCE</span>
        <h1>Attendance & Check-In</h1>
        <p>Self check-in/out is synced with admin employee attendance records (IST).</p>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="ghost-btn" onClick={load} disabled={loading}><RefreshCw size={15} /> Refresh</button>
      </div>
    </div>

    <section className="panel">
      <div className="panel-head"><div><h3>Today / Selected Day</h3><p>Status: <b>{record?.status || "Not marked"}</b></p></div><span className="date-chip"><CalendarDays size={14} /> {date}</span></div>
      <div className="metric-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginBottom: 12 }}>
        <div className="metric-card"><span>Punch In</span><strong>{time(record?.punchIn)}</strong></div>
        <div className="metric-card"><span>Punch Out</span><strong>{time(record?.punchOut)}</strong></div>
        <div className="metric-card"><span>Work Time</span><strong>{duration(record?.workMinutes || record?.totalMinutes)}</strong></div>
        <div className="metric-card"><span>Breaks / Out</span><strong>{(record?.breaks || []).length} / {(record?.outTimes || []).length}</strong></div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <button className="primary-btn" disabled={busy || !!record?.punchIn} onClick={() => act("punchIn")}><LogIn size={15} /> Punch In</button>
        <button className="ghost-btn" disabled={busy || !record?.punchIn || !!record?.punchOut} onClick={() => act("punchOut")}><LogOut size={15} /> Punch Out</button>
        <button className="ghost-btn" disabled={busy || !record?.punchIn || !!record?.punchOut || hasOpenBreak} onClick={() => act("startBreak")}><PauseCircle size={15} /> Start Break</button>
        <button className="ghost-btn" disabled={busy || !hasOpenBreak} onClick={() => act("endBreak")}><PlayCircle size={15} /> End Break</button>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select value={outType} onChange={(e) => setOutType(e.target.value as "Personal" | "Official")}>
          <option value="Personal">Personal out</option>
          <option value="Official">Official out</option>
        </select>
        <input placeholder="Out reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ minWidth: 240 }} />
        <button className="ghost-btn" disabled={busy || !record?.punchIn || !!record?.punchOut || hasOpenOut} onClick={() => act("startOut", { reason, type: outType })}>Start Out</button>
        <button className="ghost-btn" disabled={busy || !hasOpenOut} onClick={() => act("endOut")}>End Out</button>
      </div>
      {message ? <p style={{ marginTop: 10, color: message.includes("failed") || message.includes("Unable") ? "#b42318" : "#027a48" }}>{message}</p> : null}
    </section>

    <section className="panel">
      <div className="panel-head"><div><h3>Monthly Attendance History</h3><p>Present / Absent / Leave / Half Day summary.</p></div>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>
      <div className="metric-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 12, marginBottom: 12 }}>
        {(["Present","Absent","Leave","Half Day","Holiday"] as const).map((s) => <div className="metric-card" key={s}><span>{s}</span><strong>{history.filter((h) => h.status === s).length}</strong></div>)}
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Date</th><th>Status</th><th>Punch In</th><th>Punch Out</th><th>Work</th><th>Remarks</th></tr></thead>
          <tbody>
            {history.map((h) => <tr key={String(h._id || h.date)}><td>{h.date}</td><td>{h.status}</td><td>{time(h.punchIn)}</td><td>{time(h.punchOut)}</td><td>{duration(h.workMinutes || h.totalMinutes)}</td><td>{h.remarks || "—"}</td></tr>)}
            {!history.length && <tr><td colSpan={6} style={{ padding: 18, color: "var(--muted)" }}>No attendance records for this month.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  </div>;
}
