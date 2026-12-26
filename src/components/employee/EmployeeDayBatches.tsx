"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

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
  CODING: "Coding (C)",
  SCHOOL: "School (S)",
};

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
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
  const [msg, setMsg] = useState("");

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
    setMsg("");
    setRowsLoading(true);
    try {
      const res = await fetch(`/api/employee/batches/${batch.id}/attendance?date=${encodeURIComponent(date)}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to load attendance.");
      setRows(json.rows || []);
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setRowsLoading(false);
    }
  };

  const saveAttendance = async () => {
    if (!modalBatch) return;
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch(`/api/employee/batches/${modalBatch.id}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          records: rows.map((r) => ({ studentId: r.studentId, status: r.status, remark: r.remark || "" })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to save attendance.");
      setMsg("Attendance saved.");
      await load(date);
    } catch (err) {
      setMsg((err as Error).message);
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

  return (
    <section style={{ display: "grid", gap: 14 }}>
      <div className="panel-head" style={{ flexWrap: "wrap" }}>
        <div>
          <span className="eyebrow">DAY-WISE SCHEDULE · IST</span>
          <h2 style={{ margin: "3px 0" }}>My Batches — {data?.weekday || ""}, {date}</h2>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: 12 }}>
            Per-slot faculty takes precedence over batch-level assignment · {items.length} batches · {totalPresent}/{totalSeats} present today
          </p>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="ghost-btn" onClick={() => setDate((d) => shiftDate(d, -1))}>Prev</button>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            aria-label="Batch schedule date"
            style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: "6px 9px", font: "600 12px Manrope, sans-serif" }}
          />
          <button type="button" className="ghost-btn" onClick={() => setDate(todayIst())}>Today</button>
          <button type="button" className="ghost-btn" onClick={() => setDate((d) => shiftDate(d, 1))}>Next</button>
          <Link href="/employee/batches" className="ghost-btn">Full List</Link>
        </div>
      </div>

      {error && <div className="notice-panel" role="alert">{error}</div>}
      {loading && !data && <div className="skeleton-line" style={{ height: 120 }} />}

      <div className="kpi-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
        <div className="metric-card"><span>Scheduled Batches</span><strong>{items.length}</strong><small>{data?.weekday || ""}</small></div>
        <div className="metric-card"><span>Listed Seats</span><strong>{totalSeats}</strong><small>Includes multi-batch seats</small></div>
        <div className="metric-card"><span>Present Today</span><strong>{totalPresent}/{totalSeats}</strong><small>Live attendance status</small></div>
        <div className="metric-card"><span>Attendance Marked</span><strong>{items.filter((b) => b.marked).length}/{items.length}</strong><small>Day sheets saved</small></div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 12 }}>
        {items.map((b) => (
          <article key={b.id} className="panel" style={{ display: "grid", gap: 8, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
              <div>
                <span className="date-chip">{b.timeSlot || "Scheduled"}</span>
                <h3 style={{ margin: "8px 0 2px", fontSize: 15 }}>{b.code} · {b.name}</h3>
                <small style={{ color: "var(--muted)" }}>
                  {b.series.join(", ") || "—"} · {CATEGORY_LABEL[b.category]}
                  {b.slotFacultyOverride ? " · Per-slot faculty" : ""}
                </small>
              </div>
              <span className={`status-pill ${b.attendanceStatus === "COMPLETE" ? "ok" : ""}`}>
                {b.attendanceStatus.replace("_", " ")}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "#334155", display: "grid", gap: 3 }}>
              <div><b>Course:</b> {b.courseName || b.courseCode || "—"}</div>
              <div><b>Listed:</b> {b.listed} · <b>Present Today:</b> {b.present}/{b.listed}</div>
              {b.room && <div><b>Room:</b> {b.room}</div>}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              <button type="button" className="primary-btn" onClick={() => void openAttendance(b)}>Mark Attendance</button>
              <Link href={`/dashboard/course-content${b.courseCode ? `?course=${encodeURIComponent(b.courseCode)}` : ""}`} className="ghost-btn">Syllabus Progress</Link>
              <Link href={`/dashboard/batches/${b.id}/sheet`} className="ghost-btn">Batch Sheet</Link>
            </div>
          </article>
        ))}
        {!loading && items.length === 0 && (
          <div className="notice-panel" style={{ gridColumn: "1 / -1" }}>
            <b>No batches scheduled for this IST day</b>
            <p>Use the date picker or Prev/Today/Next to check another day.</p>
          </div>
        )}
      </div>

      {modalBatch && (
        <div className="dsr-slideover-backdrop" onClick={() => setModalBatch(null)}>
          <div className="dsr-slideover" onClick={(e) => e.stopPropagation()}>
            <div className="dsr-card-head">
              <div>
                <span className="eyebrow">MARK ATTENDANCE · {date}</span>
                <h2 className="dsr-card-title">{modalBatch.code} · {modalBatch.name}</h2>
                <small style={{ color: "#64748b" }}>{modalBatch.timeSlot} · {modalBatch.courseName || modalBatch.courseCode || "—"}</small>
              </div>
              <button type="button" className="dsr-btn" onClick={() => setModalBatch(null)}>Close</button>
            </div>
            {msg && <div className="notice-panel" style={{ margin: 0 }}>{msg}</div>}
            {rowsLoading && <div className="skeleton-line" style={{ height: 120 }} />}
            <div className="dsr-table-wrap">
              <table className="dsr-table" style={{ minWidth: 480 }}>
                <thead><tr><th>Student</th><th>Status</th><th>Remark</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.studentId}>
                      <td><b>{r.name}</b><small style={{ display: "block", color: "#64748b" }}>{r.stCode}</small></td>
                      <td>
                        <select
                          value={r.status}
                          onChange={(e) => setRow(r.studentId, { status: e.target.value })}
                          style={{ border: "1px solid #cbd5e1", borderRadius: 6, padding: "4px 6px" }}
                        >
                          {["PRESENT", "ABSENT", "LATE", "LEAVE"].map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </td>
                      <td>
                        <input
                          value={r.remark || ""}
                          onChange={(e) => setRow(r.studentId, { remark: e.target.value })}
                          maxLength={300}
                          placeholder="Optional"
                          style={{ border: "1px solid #cbd5e1", borderRadius: 6, padding: "4px 6px", width: "100%" }}
                        />
                      </td>
                    </tr>
                  ))}
                  {!rowsLoading && rows.length === 0 && <tr><td colSpan={3} style={{ textAlign: "center", color: "#64748b" }}>No students listed in this batch.</td></tr>}
                </tbody>
              </table>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="ghost-btn" onClick={() => setRows((prev) => prev.map((r) => ({ ...r, status: "PRESENT" })))}>Mark All Present</button>
              <button type="button" className="primary-btn" disabled={saving || rowsLoading || !rows.length} onClick={() => void saveAttendance()}>
                {saving ? "Saving…" : "Save Attendance"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
