"use client";
import { useEffect, useState } from "react";

type Row = { studentId: string; stCode: string; name: string; mobile?: string; status: "PRESENT"|"ABSENT"|"LATE"|"LEAVE"; remark: string };

const localDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function EmployeeBatchAttendancePanel({ batchId }: { batchId: string }) {
  const [date, setDate] = useState(localDate());
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [markedByName, setMarkedByName] = useState("");

  async function load() {
    setLoading(true); setMsg("");
    try {
      const res = await fetch(`/api/employee/batches/${batchId}/attendance?date=${date}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load batch attendance.");
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setMarkedByName(String(data.markedByName || ""));
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : "Unable to load."); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [date, batchId]);

  function setAll(status: Row["status"]) {
    setRows((prev) => prev.map((r) => ({ ...r, status })));
  }

  async function save() {
    setSaving(true); setMsg("");
    try {
      const res = await fetch(`/api/employee/batches/${batchId}/attendance`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, records: rows.map((r) => ({ studentId: r.studentId, status: r.status, remark: r.remark || "" })) }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save attendance.");
      setMsg(`Attendance saved for ${date}${data.markedByName ? ` by ${data.markedByName}` : ""}.`); if (data.markedByName) setMarkedByName(String(data.markedByName));
      await load();
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : "Unable to save."); }
    finally { setSaving(false); }
  }

  return <section className="panel">
    <div className="panel-head"><div><h3>Batch Student Attendance</h3><p>Mark daily attendance for assigned batch students.</p></div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="ghost-btn" onClick={() => setAll("PRESENT")}>Mark All Present</button>
        <button className="primary-btn" onClick={save} disabled={saving || loading}>{saving ? "Saving..." : "Save Attendance"}</button>
      </div>
    </div>
    {msg ? <p style={{ marginBottom: 10, color: msg.includes("saved") ? "#027a48" : "#b42318" }}>{msg}</p> : null}
    {markedByName ? <p style={{ marginBottom: 10, fontSize: 12, color: "var(--muted)" }}>Last marked by: <b>{markedByName}</b></p> : null}
    <div className="table-wrap"><table className="data-table"><thead><tr><th>ST Code</th><th>Student</th><th>Status</th><th>Remark</th></tr></thead><tbody>
      {rows.map((r, idx) => <tr key={r.studentId}>
        <td>{r.stCode || "—"}</td>
        <td><b>{r.name || "—"}</b>{r.mobile ? <div style={{ fontSize: 12, color: "var(--muted)" }}>{r.mobile}</div> : null}</td>
        <td>
          <select value={r.status} onChange={(e) => setRows((prev) => prev.map((x, i) => i === idx ? { ...x, status: e.target.value as Row["status"] } : x))}>
            <option value="PRESENT">Present</option>
            <option value="ABSENT">Absent</option>
            <option value="LATE">Late</option>
            <option value="LEAVE">Leave</option>
          </select>
        </td>
        <td><input value={r.remark || ""} onChange={(e) => setRows((prev) => prev.map((x, i) => i === idx ? { ...x, remark: e.target.value } : x))} placeholder="Remark" /></td>
      </tr>)}
      {!loading && !rows.length && <tr><td colSpan={4} style={{ padding: 16, color: "var(--muted)" }}>No students found for this batch.</td></tr>}
    </tbody></table></div>
  </section>;
}
