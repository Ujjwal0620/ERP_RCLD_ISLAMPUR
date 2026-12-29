"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, BookOpen, FileSpreadsheet, X, Check, AlertCircle } from "lucide-react";

type DaySlot = {
  day: string;
  startTime: string;
  endTime: string;
  timeSlot: string;
  series: string;
  workArea: string;
  room: string;
  facultyId: string;
  facultyName: string;
  startMinutes: number;
};

type DayBatch = {
  id: string;
  code: string;
  name: string;
  courseCode: string;
  courseName: string;
  series: string[];
  category: "DIPLOMA" | "CODING" | "SCHOOL";
  facultyName: string;
  timeSlot: string;
  room: string;
  listed: number;
  marked: boolean;
  present: number;
  attendanceStatus: "NOT_MARKED" | "PARTIAL" | "COMPLETE";
  startMinutes: number;
  slots: DaySlot[];
  slotFacultyOverride: boolean;
};

type DayPayload = {
  date: string;
  weekday: string;
  viewAll: boolean;
  today: string;
  items: DayBatch[];
};

type AttendanceRow = {
  studentId: string;
  stCode: string;
  name: string;
  mobile: string;
  status: string;
  remark: string;
};

const CATEGORY_LABEL: Record<DayBatch["category"], string> = {
  DIPLOMA: "Diploma (A/B)",
  CODING: "Coding (C / Robotics)",
  SCHOOL: "School (S)",
};

const STATUS_LABEL: Record<DayBatch["attendanceStatus"], string> = {
  COMPLETE: "Complete",
  PARTIAL: "Partial",
  NOT_MARKED: "Not Marked",
};

const STATUS_STYLE: Record<DayBatch["attendanceStatus"], string> = {
  COMPLETE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  PARTIAL: "bg-amber-50 text-amber-700 ring-amber-200",
  NOT_MARKED: "bg-slate-100 text-slate-600 ring-slate-200",
};

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function formatDateLabel(date: string) {
  const [y, m, d] = date.split("-");
  return `${d}-${m}-${y}`;
}

function humanizeStatus(status: string) {
  return STATUS_LABEL[status as DayBatch["attendanceStatus"]] || status.replace(/_/g, " ");
}

export default function EmployeeDayBatches({ initialDate }: { initialDate?: string }) {
  const [date, setDate] = useState(initialDate || todayIst());
  const [data, setData] = useState<DayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalBatch, setModalBatch] = useState<DayBatch | null>(null);
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const load = useCallback(async (targetDate: string, signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/employee/batches?date=${encodeURIComponent(targetDate)}`, {
        cache: "no-store", signal,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Unable to load batches.");
      setData(json as DayPayload);
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(date, controller.signal);
    return () => controller.abort();
  }, [date, load]);

  const openAttendance = async (batch: DayBatch) => {
    setModalBatch(batch);
    setRows([]);
    setMsg(null);
    setRowsLoading(true);
    try {
      const res = await fetch(`/api/employee/batches/${batch.id}/attendance?date=${encodeURIComponent(date)}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        const detail = json?.detail ? ` (${json.detail})` : "";
        throw new Error(`${json?.error || "Unable to load attendance."}${detail}`);
      }
      setRows(Array.isArray(json.rows) ? json.rows : []);
      setMsg(null);
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Unable to load attendance.", ok: false });
    } finally {
      setRowsLoading(false);
    }
  };

  const saveAttendance = async () => {
    if (!modalBatch) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/employee/batches/${modalBatch.id}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          records: rows.map((r) => ({ studentId: r.studentId, status: r.status, remark: r.remark || "" })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        const detail = json?.detail ? ` (${json.detail})` : "";
        const code = json?.code ? ` [${json.code}]` : "";
        throw new Error(`${json?.error || "Unable to save attendance."}${detail}${code}`);
      }
      setMsg({ text: `Attendance saved successfully (${Number(json.saved || 0)} students).`, ok: true });
      await load(date);
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Unable to save attendance.", ok: false });
    } finally {
      setSaving(false);
    }
  };

  const setRow = (studentId: string, patch: Partial<AttendanceRow>) => {
    setRows((prev) => prev.map((r) => (r.studentId === studentId ? { ...r, ...patch } : r)));
  };

  const items = data?.items || [];
  const totalSeats = items.reduce((sum, b) => sum + b.listed, 0);
  const totalPresent = items.reduce((sum, b) => sum + b.present, 0);
  const markedCount = items.filter((b) => b.marked).length;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-blue-600">Day-wise Schedule · IST</div>
          <h2 className="mt-1 text-xl font-extrabold text-[#102a43]">My Batches — {data?.weekday || ""}, {formatDateLabel(date)}</h2>
          <p className="mt-1 text-xs font-semibold text-slate-500">
            Per-slot faculty takes precedence over batch assignment · {items.length} batch{items.length === 1 ? "" : "es"} · {totalPresent}/{totalSeats} present today
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setDate((d) => shiftDate(d, -1))} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"><ChevronLeft size={14} /> Prev</button>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            aria-label="Batch schedule date"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#102a43] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          <button type="button" onClick={() => setDate(todayIst())} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50">Today</button>
          <button type="button" onClick={() => setDate((d) => shiftDate(d, 1))} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50">Next <ChevronRight size={14} /></button>
          <Link href="/employee/batches" className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100">Full List</Link>
        </div>
      </div>

      {error ? <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"><AlertCircle size={16} /> {error}</div> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Scheduled Batches", value: items.length, note: data?.weekday || "" },
          { label: "Listed Seats", value: totalSeats, note: "Includes multi-batch seats" },
          { label: "Present Today", value: `${totalPresent}/${totalSeats}`, note: "Live attendance status" },
          { label: "Attendance Marked", value: `${markedCount}/${items.length}`, note: "Day sheets saved" },
        ].map((kpi) => <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{kpi.label}</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-[#102a43]">{kpi.value}</div>
          <div className="text-[11px] font-semibold text-slate-500">{kpi.note}</div>
        </div>)}
      </div>

      {loading && !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"><div className="h-4 w-1/3 rounded bg-slate-200" /><div className="mt-4 h-5 w-2/3 rounded bg-slate-100" /><div className="mt-6 h-8 w-full rounded bg-slate-100" /></div>)}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((b) => (
          <article key={b.id} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-200 hover:shadow-md">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-extrabold text-blue-700"><CalendarDays size={12} /> {b.timeSlot || "Scheduled"}</div>
                <h3 className="mt-2 text-base font-extrabold text-[#102a43]">{b.code} · {b.name}</h3>
                <div className="mt-1 text-xs font-semibold text-slate-500">
                  {b.series.join(", ") || "—"} · {CATEGORY_LABEL[b.category]}
                  {b.slotFacultyOverride ? " · Per-slot faculty" : ""}
                </div>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${STATUS_STYLE[b.attendanceStatus]}`}>{humanizeStatus(b.attendanceStatus)}</span>
            </div>

            <div className="grid gap-1.5 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
              <div><span className="font-bold text-slate-500">Course:</span> {b.courseName || b.courseCode || "—"}</div>
              <div><span className="font-bold text-slate-500">Listed:</span> {b.listed} · <span className="font-bold text-slate-500">Present Today:</span> <b className="text-emerald-700">{b.present}/{b.listed}</b></div>
              {b.room ? <div><span className="font-bold text-slate-500">Room:</span> {b.room}</div> : null}
            </div>

            <div className="mt-auto flex flex-wrap gap-2">
              <button type="button" onClick={() => void openAttendance(b)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#102a43] px-3 py-2 text-xs font-extrabold text-white hover:bg-[#1e4976]">
                <ClipboardList size={14} /> Mark Attendance
              </button>
              <Link href={`/dashboard/course-content${b.courseCode ? `?course=${encodeURIComponent(b.courseCode)}` : ""}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"><BookOpen size={13} /> Syllabus</Link>
              <Link href={`/dashboard/batches/${b.id}/sheet`} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"><FileSpreadsheet size={13} /> Sheet</Link>
            </div>
          </article>
        ))}
        {!loading && !items.length ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center sm:col-span-2 xl:col-span-3">
            <CalendarDays size={28} className="mx-auto text-slate-400" />
            <h3 className="mt-2 text-base font-extrabold text-[#102a43]">No batches scheduled for this IST day</h3>
            <p className="mt-1 text-xs font-semibold text-slate-500">Use Prev, Today or Next to check another day.</p>
          </div>
        ) : null}
      </div>

      {modalBatch ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50" onClick={() => setModalBatch(null)}>
          <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-[#102a43] to-[#1e4976] px-5 py-4 text-white">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-200">Mark Attendance · {formatDateLabel(date)} (IST)</div>
                <h2 className="mt-1 text-lg font-extrabold">{modalBatch.code} · {modalBatch.name}</h2>
                <p className="text-xs text-sky-100">{modalBatch.timeSlot} · {modalBatch.courseName || modalBatch.courseCode || "—"}</p>
              </div>
              <button type="button" onClick={() => setModalBatch(null)} className="rounded-lg bg-white/15 p-1.5 text-white hover:bg-white/25" aria-label="Close attendance sheet"><X size={18} /></button>
            </div>

            {msg ? <div role="status" className={`mx-5 mt-4 rounded-xl border px-3 py-2 text-xs font-bold ${msg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700"}`}>{msg.text}</div> : null}

            {rowsLoading ? (
              <div className="flex-1 space-y-2 overflow-auto p-5">
                {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />)}
              </div>
            ) : (
              <div className="flex-1 overflow-auto">
                <table className="w-full min-w-[460px] text-left text-sm">
                  <thead className="sticky top-0 bg-[#eaf1f8] text-[11px] font-extrabold uppercase tracking-wider text-[#102a43]">
                    <tr><th className="px-4 py-2.5">Student</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Remark</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.studentId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5"><div className="font-bold text-[#102a43]">{r.name}</div><div className="text-[11px] text-slate-500">{r.stCode}</div></td>
                        <td className="px-4 py-2.5">
                          <select value={r.status} onChange={(e) => setRow(r.studentId, { status: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500">
                            {["PRESENT", "ABSENT", "LATE", "LEAVE"].map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
                          </select>
                        </td>
                        <td className="px-4 py-2.5">
                          <input value={r.remark || ""} onChange={(e) => setRow(r.studentId, { remark: e.target.value })} maxLength={300} placeholder="Optional" className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-blue-500" />
                        </td>
                      </tr>
                    ))}
                    {!rowsLoading && !rows.length ? <tr><td colSpan={3} className="px-4 py-8 text-center text-sm font-semibold text-slate-500">No students listed in this batch.</td></tr> : null}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
              <button type="button" onClick={() => setRows((prev) => prev.map((r) => ({ ...r, status: "PRESENT" })))} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"><Check size={14} /> Mark All Present</button>
              <button type="button" disabled={saving || rowsLoading || !rows.length} onClick={() => void saveAttendance()} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50">{saving ? "Saving…" : "Save Attendance"}</button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
