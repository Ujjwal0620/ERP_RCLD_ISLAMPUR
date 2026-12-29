"use client";
import { useCallback, useEffect, useState } from "react";
import { LogIn, LogOut, PauseCircle, PlayCircle, RefreshCw, CalendarDays, Clock3, BriefcaseBusiness, CheckCircle2, AlertCircle } from "lucide-react";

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
const STATUS_LABEL: Record<string, string> = {
  Present: "Present", Absent: "Absent", Leave: "Leave", "Half Day": "Half Day", Holiday: "Holiday",
};

const inputCls = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#102a43] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const secondaryBtn = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

export default function MyAttendancePage() {
  const [date, setDate] = useState(localDate());
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const [record, setRecord] = useState<AttendanceRecord | null>(null);
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [reason, setReason] = useState("");
  const [outType, setOutType] = useState<"Personal" | "Official">("Personal");

  const load = useCallback(async () => {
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
      setMessage({ text: e instanceof Error ? e.message : "Unable to load attendance.", ok: false });
    } finally {
      setLoading(false);
    }
  }, [date, month]);
  useEffect(() => { void load(); }, [load]);

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true); setMessage(null);
    try {
      const res = await fetch("/api/employee-attendance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, date, ...extra }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to update attendance.");
      setMessage({ text: "Attendance updated successfully.", ok: true });
      setReason("");
      await load();
    } catch (e: unknown) { setMessage({ text: (e instanceof Error ? e.message : String(e)) || "Unable to update attendance.", ok: false }); } finally { setBusy(false); }
  }

  const hasOpenBreak = (record?.breaks || []).some((b) => b.start && !b.end);
  const hasOpenOut = (record?.outTimes || []).some((o) => o.start && !o.end);
  const statusLabel = STATUS_LABEL[record?.status || ""] || (record?.status ? String(record.status) : "Not Marked");

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-gradient-to-r from-[#102a43] to-[#1e4976] px-5 py-5 text-white shadow-sm">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-200">My Attendance · IST</div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Attendance &amp; Check-In</h1>
        <p className="mt-1 text-xs text-sky-100">Self check-in/out is synced with institute attendance records (Asia/Kolkata).</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Attendance date" className="rounded-lg border border-white/25 bg-white/15 px-3 py-2 text-xs font-bold text-white outline-none [color-scheme:dark]" />
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/25 disabled:opacity-60"><RefreshCw size={14} /> Refresh</button>
      </div>
    </div>

    {message ? <div role="status" className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${message.ok ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700"}`}>
      {message.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />} {message.text}
    </div> : null}

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
        <div>
          <h2 className="text-base font-extrabold text-[#102a43]">Selected Day · {date}</h2>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">Status: <b className="text-[#102a43]">{statusLabel}</b></p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-blue-700 ring-1 ring-blue-200"><CalendarDays size={13} /> Asia/Kolkata</span>
      </div>

      <div className="p-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Check-In", value: time(record?.punchIn), icon: LogIn },
            { label: "Check-Out", value: time(record?.punchOut), icon: LogOut },
            { label: "Work Time", value: duration(record?.workMinutes || record?.totalMinutes), icon: Clock3 },
            { label: "Breaks / Outings", value: `${(record?.breaks || []).length} / ${(record?.outTimes || []).length}`, icon: BriefcaseBusiness },
          ].map((m) => {
            const Icon = m.icon;
            return <div key={m.label} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">{m.label}<Icon size={14} className="text-blue-600" /></div>
              <div className="mt-1.5 text-xl font-extrabold tabular-nums text-[#102a43]">{m.value}</div>
            </div>;
          })}
        </div>

        <div className="mt-5 border-t border-slate-100 pt-5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Check-In &amp; Breaks</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <button disabled={busy || !!record?.punchIn} onClick={() => void act("punchIn")} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"><LogIn size={15} /> Check In</button>
            <button disabled={busy || !record?.punchIn || !!record?.punchOut} onClick={() => void act("punchOut")} className="inline-flex items-center gap-1.5 rounded-lg bg-[#102a43] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1e4976] disabled:cursor-not-allowed disabled:opacity-50"><LogOut size={15} /> Check Out</button>
            <button disabled={busy || !record?.punchIn || !!record?.punchOut || hasOpenBreak} onClick={() => void act("startBreak")} className={secondaryBtn}><PauseCircle size={15} /> Start Break</button>
            <button disabled={busy || !hasOpenBreak} onClick={() => void act("endBreak")} className={secondaryBtn}><PlayCircle size={15} /> End Break</button>
          </div>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Temporary Out</h3>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select value={outType} onChange={(e) => setOutType(e.target.value as "Personal" | "Official")} aria-label="Out type" className={inputCls}>
              <option value="Personal">Personal out</option>
              <option value="Official">Official out</option>
            </select>
            <input placeholder="Reason for going out (required)" value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputCls} min-w-[240px] flex-1`} />
            <button disabled={busy || !record?.punchIn || !!record?.punchOut || hasOpenOut} onClick={() => void act("startOut", { reason, type: outType })} className={secondaryBtn}>Start Out</button>
            <button disabled={busy || !hasOpenOut} onClick={() => void act("endOut")} className={secondaryBtn}>End Out</button>
          </div>
        </div>
      </div>
    </section>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
        <div>
          <h2 className="text-base font-extrabold text-[#102a43]">Monthly Attendance History</h2>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">Present / Absent / Leave / Half Day / Holiday summary.</p>
        </div>
        <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Attendance month" className={inputCls} />
      </div>

      <div className="p-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {(["Present", "Absent", "Leave", "Half Day", "Holiday"] as const).map((s) => (
            <div key={s} className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{STATUS_LABEL[s]}</div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-[#102a43]">{history.filter((h) => h.status === s).length}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="bg-[#eaf1f8] text-[11px] font-extrabold uppercase tracking-wider text-[#102a43]">
              <tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Check-In</th><th className="px-4 py-3">Check-Out</th><th className="px-4 py-3">Work</th><th className="px-4 py-3">Remarks</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h) => <tr key={String(h._id || h.date)} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-bold tabular-nums text-[#102a43]">{h.date}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${h.status === "Present" ? "bg-emerald-50 text-emerald-700" : h.status === "Absent" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{STATUS_LABEL[h.status || ""] || h.status || "Not Marked"}</span></td>
                <td className="px-4 py-3 tabular-nums text-slate-700">{time(h.punchIn)}</td>
                <td className="px-4 py-3 tabular-nums text-slate-700">{time(h.punchOut)}</td>
                <td className="px-4 py-3 tabular-nums text-slate-700">{duration(h.workMinutes || h.totalMinutes)}</td>
                <td className="px-4 py-3 text-slate-600">{h.remarks || "—"}</td>
              </tr>)}
              {!loading && !history.length ? <tr><td colSpan={6} className="px-4 py-10 text-center text-sm font-semibold text-slate-500">No attendance records for this month.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  </div>;
}
