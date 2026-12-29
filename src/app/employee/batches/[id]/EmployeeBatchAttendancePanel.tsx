"use client";
import { useCallback, useEffect, useState } from "react";
import { ClipboardList, CalendarDays, CheckCircle2, AlertCircle, UserRound, Save } from "lucide-react";

type Row = { studentId: string; stCode: string; name: string; mobile?: string; status: "PRESENT"|"ABSENT"|"LATE"|"LEAVE"; remark: string };

const localDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const inputCls = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#102a43] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function EmployeeBatchAttendancePanel({ batchId }: { batchId: string }) {
  const [date, setDate] = useState(localDate());
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [markedByName, setMarkedByName] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setMsg(null);
    try {
      const res = await fetch(`/api/employee/batches/${batchId}/attendance?date=${date}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) {
        const detail = data?.detail ? ` (${data.detail})` : "";
        throw new Error(`${data?.error || "Unable to load batch attendance."}${detail}`);
      }
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setMarkedByName(String(data.markedByName || ""));
    } catch (e: unknown) { setMsg({ text: e instanceof Error ? e.message : "Unable to load batch attendance.", ok: false }); }
    finally { setLoading(false); }
  }, [date, batchId]);
  useEffect(() => { void load(); }, [load]);

  function setAll(status: Row["status"]) {
    setRows((prev) => prev.map((r) => ({ ...r, status })));
  }

  async function save() {
    setSaving(true); setMsg(null);
    try {
      const res = await fetch(`/api/employee/batches/${batchId}/attendance`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, records: rows.map((r) => ({ studentId: r.studentId, status: r.status, remark: r.remark || "" })) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) {
        const detail = data?.detail ? ` (${data.detail})` : "";
        const code = data?.code ? ` [${data.code}]` : "";
        throw new Error(`${data?.error || "Unable to save attendance."}${detail}${code}`);
      }
      setMsg({ text: `Attendance saved for ${date}${data.markedByName ? ` by ${data.markedByName}` : ""} (${Number(data.saved || 0)} students).`, ok: true });
      if (data.markedByName) setMarkedByName(String(data.markedByName));
      await load();
    } catch (e: unknown) { setMsg({ text: e instanceof Error ? e.message : "Unable to save attendance.", ok: false }); }
    finally { setSaving(false); }
  }

  const presentCount = rows.filter((r) => r.status === "PRESENT" || r.status === "LATE").length;

  return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
      <div>
        <h2 className="text-base font-extrabold text-[#102a43]">Batch Student Attendance</h2>
        <p className="mt-0.5 text-xs font-semibold text-slate-500">
          Mark daily attendance · <b className="text-emerald-700">{presentCount}/{rows.length}</b> present or late
          {markedByName ? ` · Last marked by: ${markedByName}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Attendance date" className={inputCls} />
        <button className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={saving || loading || !rows.length} onClick={() => setAll("PRESENT")}>
          <CheckCircle2 size={14} /> Mark All Present
        </button>
        <button className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50" onClick={() => void save()} disabled={saving || loading || !rows.length}>
          <Save size={14} /> {saving ? "Saving…" : "Save Attendance"}
        </button>
      </div>
    </div>

    <div className="p-5">
      {msg ? <div role="status" className={`mb-4 flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold ${msg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700"}`}>
        {msg.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />} {msg.text}
      </div> : null}

      {loading ? (
        <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-11 animate-pulse rounded-lg bg-slate-100" />)}</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead className="bg-[#eaf1f8] text-[11px] font-extrabold uppercase tracking-wider text-[#102a43]">
              <tr>
                <th className="px-4 py-3"><span className="inline-flex items-center gap-1"><UserRound size={12} /> Student Code</span></th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3"><span className="inline-flex items-center gap-1"><ClipboardList size={12} /> Status</span></th>
                <th className="px-4 py-3">Remark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, idx) => <tr key={r.studentId} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-bold tabular-nums text-[#102a43]">{r.stCode || "—"}</td>
                <td className="px-4 py-3"><div className="font-bold text-[#102a43]">{r.name || "—"}</div>{r.mobile ? <div className="text-[11px] text-slate-500">{r.mobile}</div> : null}</td>
                <td className="px-4 py-3">
                  <select value={r.status} onChange={(e) => setRows((prev) => prev.map((x, i) => i === idx ? { ...x, status: e.target.value as Row["status"] } : x))} className={inputCls}>
                    <option value="PRESENT">Present</option>
                    <option value="ABSENT">Absent</option>
                    <option value="LATE">Late</option>
                    <option value="LEAVE">Leave</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <input value={r.remark || ""} onChange={(e) => setRows((prev) => prev.map((x, i) => i === idx ? { ...x, remark: e.target.value } : x))} placeholder="Optional remark" className={`${inputCls} w-full`} />
                </td>
              </tr>)}
              {!loading && !rows.length && <tr><td colSpan={4} className="px-4 py-10 text-center text-sm font-semibold text-slate-500"><CalendarDays size={20} className="mx-auto mb-2 text-slate-400" />No students found for this batch.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  </section>;
}
