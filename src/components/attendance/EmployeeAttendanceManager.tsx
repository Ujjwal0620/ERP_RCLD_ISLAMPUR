"use client";
import { useEffect, useState } from "react";

type Row = {
  employee: { _id: string; fullName: string; employeeId: string; department?: string; designation?: string; status?: string };
  record: Record<string, unknown> | null;
  marked: boolean;
  status: string;
};

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const time = (v?: string | null) => v ? new Date(v).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—";
const dur = (m?: number) => { const n = Math.max(0, Number(m || 0)); return `${Math.floor(n/60)}h ${String(n%60).padStart(2,"0")}m`; };

export default function EmployeeAttendanceManager() {
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [busyId, setBusyId] = useState("");

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/employee-attendance?date=${encodeURIComponent(date)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load attendance.");
      setRows(data.teamAttendance || []);
      setSummary(data.summary || {});
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : "Unable to load attendance."); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [date]);

  async function setStatus(employeeId: string, status: string, remarks?: string) {
    setBusyId(employeeId); setMsg("");
    try {
      const res = await fetch("/api/employee-attendance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "setStatus", employeeId, date, status, remarks: remarks || "" }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to update.");
      await load();
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : "Unable to update."); }
    finally { setBusyId(""); }
  }

  async function markAllPresent() {
    if (!confirm(`Mark all unmarked employees as Present for ${date}?`)) return;
    for (const row of rows) {
      if (!row.marked) {
        // sequential to avoid hammering; small staff size
        // eslint-disable-next-line no-await-in-loop
        await setStatus(row.employee._id, "Present");
      }
    }
  }

  return <div style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">WORKFORCE</span>
        <h1>Employee Attendance</h1>
        <p>Monitor daily employee check-ins and mark attendance status. Employee self check-in/out also appears here.</p>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="ghost-btn" onClick={markAllPresent} disabled={loading}>Mark All Unmarked Present</button>
        <button className="ghost-btn" onClick={load} disabled={loading}>Refresh</button>
      </div>
    </div>

    <div className="metric-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
      <div className="metric-card"><span>Total Employees</span><strong>{Number(summary.total || 0)}</strong></div>
      <div className="metric-card"><span>Marked</span><strong>{Number(summary.marked || 0)}</strong></div>
      <div className="metric-card"><span>Not Marked</span><strong>{Number(summary.notMarked || 0)}</strong></div>
      <div className="metric-card"><span>Present</span><strong>{Number(summary.present || 0)}</strong></div>
      <div className="metric-card"><span>Absent</span><strong>{Number(summary.absent || 0)}</strong></div>
      <div className="metric-card"><span>Leave</span><strong>{Number(summary.leave || 0)}</strong></div>
    </div>

    {msg ? <div className="notice-panel"><b>Attendance</b><p>{msg}</p></div> : null}

    <section className="panel">
      <div className="panel-head"><div><h3>Daily Register — {date}</h3><p>Present/Absent/Leave/Half Day/Holiday can be set by admin. Punch times come from employee self check-in.</p></div></div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Employee</th><th>Department</th><th>Status</th><th>Punch In</th><th>Punch Out</th><th>Work</th><th>Actions</th></tr></thead><tbody>
        {rows.map((row) => <tr key={row.employee._id}>
          <td><b>{row.employee.fullName || "—"}</b><div style={{ fontSize: 12, color: "var(--muted)" }}>{row.employee.employeeId || ""}</div></td>
          <td>{row.employee.department || "—"}<div style={{ fontSize: 12, color: "var(--muted)" }}>{row.employee.designation || ""}</div></td>
          <td>
            <span style={{ padding: "3px 8px", borderRadius: 999, fontSize: 12, background: row.status==="Present"?"#ecfdf3":row.status==="Absent"?"#fef3f2":row.status==="Leave"?"#fffaeb":row.status==="Half Day"?"#eff8ff":"#f8fafc", color: row.status==="Present"?"#027a48":row.status==="Absent"?"#b42318":row.status==="Leave"?"#b54708":row.status==="Half Day"?"#175cd3":"#667085" }}>
              {row.status}
            </span>
          </td>
          <td>{time((row.record?.punchIn as string | null | undefined) || null)}</td>
          <td>{time((row.record?.punchOut as string | null | undefined) || null)}</td>
          <td>{dur(Number(row.record?.workMinutes || row.record?.totalMinutes || 0))}</td>
          <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(["Present","Absent","Leave","Half Day","Holiday"] as const).map((s) => (
              <button key={s} className={row.status===s?"primary-btn":"ghost-btn"} style={{ padding: "4px 8px", fontSize: 12 }} disabled={busyId===row.employee._id} onClick={() => setStatus(row.employee._id, s)}>{s}</button>
            ))}
          </td>
        </tr>)}
        {!loading && !rows.length && <tr><td colSpan={7} style={{ padding: 16, color: "var(--muted)" }}>No employees found.</td></tr>}
      </tbody></table></div>
    </section>
  </div>;
}
