"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import WeeklyTimetableGrid, { selectionKey } from "@/components/academics/WeeklyTimetableGrid";
import { expandSeriesToScheduleSlots, formatSeriesPairLabel, getSeriesPair, listSeriesPairs, type SlotColumn } from "@/lib/timetable";
import { formatINR } from "@/lib/format";
import { formatBatchOptionLabel } from "@/lib/academics/batch-option";
import { printBatchSheet } from "@/features/batches/print/printBatchSheet";

type CourseOption = { code: string; name: string };
type FacultyOption = { id: string; name: string };
type Slot = { day: string; startTime: string; endTime: string; room: string; note: string; workArea?: string; series?: string; facultyId?: string; facultyName?: string };
export type BatchWorkspaceData = {
  id: string; code: string; name: string; courseCode: string; courseName: string;
  facultyId: string; facultyName: string; startDate: string; endDate: string; capacity: number;
  status: string; room: string; notes: string; schedule: Slot[]; active: boolean;
};
type MovementInfo = {
  action: string;
  remark: string;
  occurredAt?: string | null;
  actor?: string;
  actorRole?: string;
  fromBatchCode?: string;
  toBatchCode?: string;
  fromBatchName?: string;
  toBatchName?: string;
  fromFaculty?: string;
  toFaculty?: string;
  fromSeries?: string[];
  toSeries?: string[];
  attendanceSnapshot?: { from?: { total?: number; present?: number; percentage?: number }; to?: { total?: number; present?: number; percentage?: number } } | null;
};
type RosterRow = {
  index: number; id: string; name: string; stCode: string; studentCode?: string; formNo: string; mobile: string; course: string; status: string;
  fee: { totalFee: number; paid: number; due: number; monthlyInstallment: number; monthlyDuePrevious: number; monthlyDueCurrent: number; monthlyDueTotal: number; feeStatus: string; studentCode?: string; totalFees?: number; totalPaid?: number; totalDueFees?: number; monthlyFeesDue?: number; previousDue?: number; dueTillNow?: number };
  movementCount?: number;
  latestMovement?: MovementInfo | null;
  shiftedIntoThisBatch?: boolean;
  rejoinedIntoThisBatch?: boolean;
};
type BatchMeta = {
  id: string; code: string; name: string; courseCode: string; courseName: string; capacity: number; status: string;
  facultyName: string; facultyDisplay: string; series: string[]; timingSummary: string;
};

function movementBadge(row: RosterRow) {
  const movement = row.latestMovement;
  if (!movement) return null;
  if (row.shiftedIntoThisBatch) {
    return {
      label: `Shifted: ${movement.fromBatchCode || "—"} → ${movement.toBatchCode || "—"}`,
      tone: "shift",
      title: `Shifted on ${movement.occurredAt ? new Date(movement.occurredAt).toLocaleDateString("en-GB") : "—"} · From: ${movement.fromBatchCode || "—"}${movement.fromBatchName ? ` (${movement.fromBatchName})` : ""} — ${movement.fromFaculty || "Unassigned"} → To: ${movement.toBatchCode || "—"}${movement.toBatchName ? ` (${movement.toBatchName})` : ""} — ${movement.toFaculty || "Unassigned"}${movement.remark ? ` · Remark: ${movement.remark}` : ""}`,
    };
  }
  if (row.rejoinedIntoThisBatch) {
    return {
      label: `Rejoined (Drop Back) → ${movement.toBatchCode || "—"}`,
      tone: "rejoin",
      title: `Rejoined on ${movement.occurredAt ? new Date(movement.occurredAt).toLocaleDateString("en-GB") : "—"}${movement.remark ? ` · Remark: ${movement.remark}` : ""}`,
    };
  }
  return null;
}

function movementRoute(row: RosterRow): { pill: string; route: string; tone: string; detail: string } {
  const movement = row.latestMovement;
  if (!movement) return { pill: "Current", route: "—", tone: "current", detail: "No batch movement recorded." };
  const footprint = movement.attendanceSnapshot?.from;
  const footprintText = footprint ? `Attendance: ${footprint.total ?? 0} records · ${footprint.percentage ?? 0}% present` : "Attendance: no records in previous batch";
  if (movement.action === "TRANSFERRED") {
    return {
      pill: "Shifted",
      route: `${movement.fromBatchCode || "—"} → ${movement.toBatchCode || "—"}`,
      tone: "shift",
      detail: `From: ${movement.fromBatchCode || "—"}${movement.fromBatchName ? ` — ${movement.fromBatchName}` : ""} (${movement.fromFaculty || "Unassigned"}) → To: ${movement.toBatchCode || "—"}${movement.toBatchName ? ` — ${movement.toBatchName}` : ""} (${movement.toFaculty || "Unassigned"})\nSeries: ${(movement.fromSeries || []).join(", ") || "—"} → ${(movement.toSeries || []).join(", ") || "—"}\n${movement.remark ? `Remark: ${movement.remark}\n` : ""}${footprintText}`,
    };
  }
  if (movement.action === "REJOINED") {
    return {
      pill: "Rejoined",
      route: `Dropout → ${movement.toBatchCode || "—"}`,
      tone: "rejoin",
      detail: `Drop back to ${movement.toBatchCode || "—"} (${movement.toFaculty || "Unassigned"})\n${movement.remark ? `Remark: ${movement.remark}\n` : ""}${footprintText}`,
    };
  }
  if (movement.action === "DROPPED_OUT") {
    return {
      pill: "Dropped Out",
      route: `${movement.fromBatchCode || row.stCode || "—"} → Dropout`,
      tone: "dropout",
      detail: `${movement.remark ? `Remark: ${movement.remark}\n` : ""}${footprintText}`,
    };
  }
  return { pill: "Current", route: "—", tone: "current", detail: movement.remark || "No route recorded." };
}
type BatchOption = {
  id: string;
  batchCode: string;
  name: string;
  courseCode: string;
  courseName?: string;
  courseDisplay?: string;
  series?: string[];
  timingSummary?: string;
  facultyDisplay?: string;
  capacity?: number;
  assignedCount?: number;
  remaining?: number | null;
};
type AttendanceRow = { id: string; name: string; stCode: string; mobile: string; course: string; status: string; remark: string };

const DAYS = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];

export default function BatchWorkspace({ batch, courses, faculty }: { batch: BatchWorkspaceData; courses: CourseOption[]; faculty: FacultyOption[] }) {
  const router = useRouter();
  const [data, setData] = useState(batch);
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [totals, setTotals] = useState({ totalFee: 0, paid: 0, due: 0, monthlyDue: 0 });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0,10));
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [occupied, setOccupied] = useState<Record<string, { batchCode: string; batchName: string; status?: string }>>({});

  // attendance
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0,10));
  const [attRows, setAttRows] = useState<AttendanceRow[]>([]);
  const [attSubject, setAttSubject] = useState("");
  const [attNote, setAttNote] = useState("");
  const [attBusy, setAttBusy] = useState(false);
  const [attMsg, setAttMsg] = useState("");

  // actions / contact / movement
  const [actionStudent, setActionStudent] = useState<RosterRow | null>(null);
  const [callRemark, setCallRemark] = useState("");
  const [moveRemark, setMoveRemark] = useState("");
  const [moveToBatchId, setMoveToBatchId] = useState("");
  const [allBatches, setAllBatches] = useState<BatchOption[]>([]);
  const [actionBusy, setActionBusy] = useState(false);
  const [batchMeta, setBatchMeta] = useState<BatchMeta | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTargetId, setBulkTargetId] = useState("");
  const [bulkRemark, setBulkRemark] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  async function loadRoster(date = asOf) {
    setLoading(true);
    try {
      const res = await fetch(`/api/batches/${batch.id}/roster?date=${encodeURIComponent(date)}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({})) as { students?: RosterRow[]; totals?: typeof totals; batch?: BatchMeta; error?: string };
      if (!res.ok) throw new Error(json.error || "LOAD_FAILED");
      const nextRoster = Array.isArray(json.students) ? json.students : [];
      setRoster(nextRoster);
      if (json.batch) setBatchMeta(json.batch);
      // Drop selections that no longer exist (shifted/dropped students).
      setSelectedIds((prev) => prev.filter((id) => nextRoster.some((row) => row.id === id)));
      if (json.totals) setTotals(json.totals);
    } catch (e) { setMessage(e instanceof Error ? e.message : "LOAD_FAILED"); }
    finally { setLoading(false); }
  }

  async function loadOccupied() {
    const res = await fetch(`/api/batches/occupied?excludeId=${encodeURIComponent(batch.id)}`, { cache: "no-store" });
    const json = await res.json().catch(() => ({})) as { occupied?: typeof occupied };
    if (res.ok && json.occupied) setOccupied(json.occupied);
  }

  async function loadAttendance(date = attDate) {
    try {
      const res = await fetch(`/api/batches/${batch.id}/attendance?date=${encodeURIComponent(date)}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({})) as { students?: AttendanceRow[]; subject?: string; sessionNote?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "LOAD_FAILED");
      setAttRows((Array.isArray(json.students) ? json.students : []).map((s) => ({ ...s, status: s.status || "PRESENT", remark: s.remark || "" })));
      setAttSubject(String(json.subject || ""));
      setAttNote(String(json.sessionNote || ""));
    } catch (e) { setAttMsg(e instanceof Error ? e.message : "LOAD_FAILED"); }
  }

  useEffect(() => { void loadRoster(); void loadOccupied(); void loadAttendance(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/students/bulk-assign-batch', { cache: 'no-store' });
        const json = await res.json().catch(() => ({})) as { items?: BatchOption[] };
        if (res.ok && Array.isArray(json.items)) setAllBatches(json.items);
      } catch { /* ignore */ }
    })();
  }, []);

  const selectedSeriesCodes = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of data.schedule) {
      const code = String(s.series || "").trim().toUpperCase();
      if (!code || seen.has(code) || !getSeriesPair(code)) continue;
      seen.add(code); out.push(code);
    }
    return out;
  }, [data.schedule]);

  const selectedKeys = useMemo(() => data.schedule.filter((s) => s.day && s.startTime && s.workArea).map((s) => selectionKey({ day: s.day, time: s.startTime, workArea: s.workArea || "" })), [data.schedule]);
  const allSeriesOptions = useMemo(() => listSeriesPairs(), []);

  function toggleSeries(seriesCode: string) {
    const code = String(seriesCode || "").trim().toUpperCase();
    if (!code) return;
    setData((d) => {
      const has = d.schedule.some((s) => String(s.series || "").trim().toUpperCase() === code);
      if (has) return { ...d, schedule: d.schedule.filter((s) => String(s.series || "").trim().toUpperCase() !== code) };
      const pair = getSeriesPair(code);
      if (!pair) return d;
      const batchFacultyName = faculty.find((x) => x.id === d.facultyId)?.name || "";
      const newSlots: Slot[] = pair.slots.map((s) => ({
        day: s.day, startTime: s.time, endTime: s.time, room: d.room || "", note: "",
        workArea: s.slot, series: s.series, facultyId: d.facultyId || "", facultyName: batchFacultyName,
      }));
      return { ...d, schedule: [...d.schedule, ...newSlots] };
    });
  }

  function toggleGridSlot(sel: { day: string; time: string; hour: number; workArea: SlotColumn; series: string }) {
    toggleSeries(sel.series);
  }
  function updateSlot(i: number, patch: Partial<Slot>) { setData((d) => ({ ...d, schedule: d.schedule.map((s, idx) => idx === i ? { ...s, ...patch } : s) })); }
  function removeSlot(i: number) { setData((d) => ({ ...d, schedule: d.schedule.filter((_, idx) => idx !== i) })); }

  async function saveBatch() {
    setBusy(true); setMessage("");
    try {
      const res = await fetch(`/api/batches/${batch.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "SAVE_FAILED");
      setMessage("Batch updated. New timetable slots are locked and released series are free again."); setEditing(false); await Promise.all([loadOccupied(), loadRoster(asOf)]); router.refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : "SAVE_FAILED"); }
    finally { setBusy(false); }
  }

  async function removeFromBatch(studentId: string, name: string) {
    if (!window.confirm(`Remove ${name} from this batch? This removes batch membership only. Student record, fees, payments, and history will NOT be deleted.`)) return;
    const res = await fetch(`/api/batches/${batch.id}/students`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ studentIds: [studentId] }) });
    const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) { setMessage(json.error || "REMOVE_FAILED"); return; }
    setMessage(`${name} removed from batch membership. Student/fee data preserved.`);
    await loadRoster(asOf); await loadAttendance(attDate);
  }

  async function deleteBatch() {
    setDeleteError("");
    setConfirmDelete(true);
  }

  async function confirmDeleteBatch() {
    setBusy(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/batches/${batch.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string; message?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || `DELETE_FAILED (HTTP ${res.status})`);
      router.push("/dashboard/batches");
      router.refresh();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "DELETE_FAILED");
      setBusy(false);
    }
  }

  async function saveCallRemark() {
    if (!actionStudent) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/students/${actionStudent.id}/contact-log`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'CALL', callingRemark: callRemark, remark: callRemark, batchId: batch.id }) });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || 'SAVE_FAILED');
      setMessage(`Call remark saved for ${actionStudent.name}.`);
      setCallRemark('');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'SAVE_FAILED'); }
    finally { setActionBusy(false); }
  }

  async function doMovement(action: 'TRANSFERRED' | 'DROPPED_OUT' | 'REJOINED') {
    if (!actionStudent) return;
    if ((action === 'TRANSFERRED' || action === 'REJOINED') && !moveToBatchId) { setMessage('Select a destination batch.'); return; }
    if (moveRemark.trim().length < 3) { setMessage('Enter a remark of at least 3 characters.'); return; }
    if (action === 'DROPPED_OUT' && !window.confirm(`Mark ${actionStudent.name} as dropout? The seat is freed and the student appears in the Dropout register. Fees, payments and history stay intact.`)) return;
    setActionBusy(true); setMessage('');
    try {
      const res = await fetch(`/api/students/${actionStudent.id}/movement`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, fromBatchId: batch.id, toBatchId: moveToBatchId || undefined, remark: moveRemark.trim() }) });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || 'MOVEMENT_FAILED');
      setMessage(`${actionStudent.name}: ${action === 'TRANSFERRED' ? 'shifted' : action === 'DROPPED_OUT' ? 'marked dropout' : 'rejoined'} successfully.`);
      setActionStudent(null); setMoveRemark(''); setMoveToBatchId('');
      await loadRoster(asOf); await loadAttendance(attDate);
      router.refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'MOVEMENT_FAILED'); }
    finally { setActionBusy(false); }
  }

  async function shiftSelected() {
    if (!selectedIds.length) return;
    if (!bulkTargetId) { setMessage('Select a destination batch.'); return; }
    if (bulkRemark.trim().length < 3) { setMessage('Enter a remark of at least 3 characters.'); return; }
    setBulkBusy(true); setMessage('');
    try {
      const res = await fetch(`/api/batches/${batch.id}/transfer-students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentIds: selectedIds, toBatchId: bulkTargetId, remark: bulkRemark.trim() }),
      });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string; shifted?: number };
      if (!res.ok || !json.ok) throw new Error(json.error || 'SHIFT_FAILED');
      setMessage(`${json.shifted ?? selectedIds.length} student(s) shifted successfully.`);
      setSelectedIds([]); setBulkOpen(false); setBulkTargetId(''); setBulkRemark('');
      await loadRoster(asOf); await loadAttendance(attDate);
      router.refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'SHIFT_FAILED'); }
    finally { setBulkBusy(false); }
  }

  function printSheet() {
    printBatchSheet({
      batch: {
        code: batchMeta?.code || data.code,
        name: batchMeta?.name || data.name,
        courseCode: batchMeta?.courseCode || data.courseCode,
        courseName: batchMeta?.courseName || data.courseName,
        facultyDisplay: batchMeta?.facultyDisplay || data.facultyName || "Unassigned",
        series: batchMeta?.series || [],
        timingSummary: batchMeta?.timingSummary || "Timing not set",
        capacity: Number(batchMeta?.capacity ?? data.capacity ?? 0),
        room: data.room || "",
      },
      students: roster.map((row) => ({
        name: row.name,
        studentCode: row.studentCode || row.stCode || row.formNo || "",
        stCode: row.stCode,
        formNo: row.formNo,
        mobile: row.mobile,
        course: row.course,
        fee: row.fee,
        movementTag: row.shiftedIntoThisBatch && row.latestMovement
          ? `Shifted: ${row.latestMovement.fromBatchCode || "—"} → ${row.latestMovement.toBatchCode || "—"}`
          : row.rejoinedIntoThisBatch
            ? `Rejoined → ${row.latestMovement?.toBatchCode || "—"}`
            : "",
      })),
      totals: roster.reduce((acc, row) => {
        acc.totalFees += row.fee.totalFees ?? row.fee.totalFee ?? 0;
        acc.totalPaid += row.fee.totalPaid ?? row.fee.paid ?? 0;
        acc.totalDueFees += row.fee.totalDueFees ?? row.fee.due ?? 0;
        acc.monthlyFeesDue += row.fee.monthlyFeesDue ?? row.fee.monthlyDueCurrent ?? 0;
        acc.previousDue += row.fee.previousDue ?? row.fee.monthlyDuePrevious ?? 0;
        acc.dueTillNow += row.fee.dueTillNow ?? row.fee.monthlyDueTotal ?? 0;
        return acc;
      }, { totalFees: 0, totalPaid: 0, totalDueFees: 0, monthlyFeesDue: 0, previousDue: 0, dueTillNow: 0 }),
    });
  }

  async function saveAttendance() {
    setAttBusy(true); setAttMsg("");
    try {
      const res = await fetch(`/api/batches/${batch.id}/attendance`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: attDate, subject: attSubject, sessionNote: attNote, records: attRows.map((r) => ({ studentId: r.id, status: r.status || "PRESENT", remark: r.remark || "" })) }) });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string; saved?: number };
      if (!res.ok || !json.ok) throw new Error(json.error || "SAVE_FAILED");
      setAttMsg(`Attendance saved (${json.saved ?? attRows.length} students).`);
    } catch (e) { setAttMsg(e instanceof Error ? e.message : "SAVE_FAILED"); }
    finally { setAttBusy(false); }
  }

  function markAll(status: string) { setAttRows((rows) => rows.map((r) => ({ ...r, status }))); }

  return <section className="page-stack">
    <div className="erp-card">
      <div className="erp-card-head">
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>Batches / {data.code}</p>
          <h2 style={{ margin: "4px 0" }}>{data.code} — {data.name}</h2>
          <p style={{ margin: 0 }}>{data.courseCode ? `${data.courseCode} · ${data.courseName}` : "No course linked"} {data.facultyName ? `· Faculty: ${data.facultyName}` : ""}</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/dashboard/batches" className="secondary-action">Back to Batches</Link>
          <button type="button" className="primary-action" onClick={printSheet} disabled={loading}><Printer size={14} /> Print Batch Sheet</button>
          <button type="button" className="secondary-action" onClick={() => setEditing((v) => !v)}>{editing ? "Close edit" : "Edit Batch"}</button>
          <button type="button" className="secondary-action" onClick={() => { void loadRoster(asOf); void loadAttendance(attDate); }}>Refresh</button>
          <button type="button" className="secondary-action danger-action" disabled={busy} onClick={() => void deleteBatch()}>Delete Batch</button>
        </div>
      </div>
      {message && <p className="toast-message">{message}</p>}
      <div className="metric-grid">
        <div className="metric-card"><span>Course</span><b>{data.courseCode || "—"}</b><small>{data.courseName || ""}</small></div>
        <div className="metric-card"><span>Students</span><b>{roster.length}/{data.capacity || "—"}</b><small>Capacity / assigned</small></div>
        <div className="metric-card"><span>Total Due</span><b>{formatINR(totals.due)}</b><small>As of {asOf}</small></div>
        <div className="metric-card"><span>Collected</span><b>{formatINR(totals.paid)}</b><small>Total fee {formatINR(totals.totalFee)}</small></div>
      </div>
    </div>

    {editing && <div className="erp-card">
      <div className="erp-card-head"><div><h3>Edit batch</h3><p>Update batch master and schedule slots. Occupied slots from other active batches are locked.</p></div></div>
      <div className="student-form-grid">
        <label>Batch code<input value={data.code} onChange={(e) => setData({ ...data, code: e.target.value.toUpperCase() })} /></label>
        <label>Batch name<input value={data.name} onChange={(e) => setData({ ...data, name: e.target.value })} /></label>
        <label>Course<select value={data.courseCode} onChange={(e) => setData({ ...data, courseCode: e.target.value })}><option value="">No course linked</option>{courses.map((c)=><option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}</select></label>
        <label>Faculty<select value={data.facultyId} onChange={(e) => setData({ ...data, facultyId: e.target.value })}><option value="">Unassigned</option>{faculty.map((f)=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label>Status<select value={data.status} onChange={(e) => setData({ ...data, status: e.target.value })}><option value="PLANNED">Planned</option><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option></select></label>
        <label>Capacity<input type="number" min={0} value={data.capacity} onChange={(e) => setData({ ...data, capacity: Number(e.target.value) })} /></label>
        <label>Room<input value={data.room} onChange={(e) => setData({ ...data, room: e.target.value })} /></label>
        <label>Start date<input type="date" value={data.startDate} onChange={(e) => setData({ ...data, startDate: e.target.value })} /></label>
        <label>End date<input type="date" value={data.endDate} onChange={(e) => setData({ ...data, endDate: e.target.value })} /></label>
        <label className="form-full">Notes<textarea rows={2} value={data.notes} onChange={(e) => setData({ ...data, notes: e.target.value })} /></label>
      </div>
      <div style={{ marginTop: 16 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap", marginBottom: 10 }}>
          <label style={{ minWidth: 420, flex: "1 1 420px" }}>
            <span className="muted" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>Quick add by series (auto-selects Theory + Lab)</span>
            <select className="filter-select" defaultValue="" onChange={(e) => { const v = e.target.value; if (!v) return; toggleSeries(v); e.currentTarget.value = ""; }}>
              <option value="">Select series… (selecting adds BOTH Theory + Lab)</option>
              {allSeriesOptions.map((p) => {
                const selected = selectedSeriesCodes.includes(p.series);
                const occ = occupied[selectionKey({ day: p.theorySlot.day, time: p.theorySlot.time, workArea: p.theorySlot.slot })] || occupied[selectionKey({ day: p.labSlot.day, time: p.labSlot.time, workArea: p.labSlot.slot })];
                return <option key={p.series} value={p.series} disabled={!!occ && !selected}>{formatSeriesPairLabel(p.series)}{occ && !selected ? ` — OCCUPIED (${occ.batchCode})` : selected ? " — selected" : ""}</option>;
              })}
            </select>
          </label>
          <span className="status-pill ok" style={{ whiteSpace: "nowrap" }}>{selectedSeriesCodes.length} series selected ({selectedSeriesCodes.length * 2} hourly slots: {selectedSeriesCodes.length} Theory + {selectedSeriesCodes.length} Lab)</span>
        </div>
        <WeeklyTimetableGrid occupied={occupied} selectedKeys={selectedKeys} selectedSeries={selectedSeriesCodes} onToggleSeries={toggleSeries} onToggle={toggleGridSlot} title="BATCH SCHEDULE — SELECT SLOTS" subtitle="Click any Theory or Lab cell to select the full 2-hour pair. Occupied slots from other active batches are locked." />
        <div style={{ marginTop: 12 }}>
          <h4 style={{ margin: "0 0 8px" }}>Selected series (paired Theory + Lab)</h4>
          {selectedSeriesCodes.length ? <div className="student-table-wrap" style={{ marginBottom: 12 }}><table className="student-table">
            <thead><tr><th>Series</th><th>Day</th><th>Theory</th><th>Lab (Auto-selected)</th><th>Combined</th><th></th></tr></thead>
            <tbody>{selectedSeriesCodes.map((code) => { const pair = getSeriesPair(code); if (!pair) return null; return <tr key={code}><td><span className="code-badge">{pair.series}</span></td><td>{pair.day}</td><td>{pair.theorySlot.time} <span className="muted">({pair.theorySlot.slot})</span></td><td>{pair.labSlot.time} <span className="muted">({pair.labSlot.slot})</span> <span className="status-pill ok" style={{ marginLeft: 6, fontSize: 10 }}>Auto</span></td><td className="tabular-nums">{pair.combinedTimeRange}</td><td><button type="button" className="table-link" onClick={() => toggleSeries(code)}>Remove</button></td></tr>; })}</tbody>
          </table></div> : <p className="empty-copy" style={{ marginBottom: 10 }}>No series selected.</p>}
          <h4 style={{ margin: "0 0 8px" }}>Day-wise faculty / slot rows (saved)</h4>
          <p className="muted" style={{ margin: "0 0 8px", fontSize: 12 }}>Each selected series saves 2 slot rows (Theory + Lab). Batch-level faculty is applied to both by default; override per slot if needed.</p>
          {data.schedule.length ? <div className="student-table-wrap"><table className="student-table">
            <thead><tr><th>Day</th><th>Time</th><th>End</th><th>Work area</th><th>Series</th><th>Faculty (this day)</th><th>Room</th><th>Note</th><th></th></tr></thead>
            <tbody>{data.schedule.map((slot, i) => <tr key={i}>
              <td><select value={slot.day} onChange={(e)=>updateSlot(i,{day:e.target.value})}>{DAYS.map((d)=><option key={d} value={d}>{d}</option>)}</select></td>
              <td><input value={slot.startTime} onChange={(e)=>updateSlot(i,{startTime:e.target.value})} /></td>
              <td><input value={slot.endTime} onChange={(e)=>updateSlot(i,{endTime:e.target.value})} /></td>
              <td><input value={slot.workArea||""} onChange={(e)=>updateSlot(i,{workArea:e.target.value})} /></td>
              <td><input value={slot.series||""} onChange={(e)=>updateSlot(i,{series:e.target.value})} /></td>
              <td><select value={slot.facultyId||""} onChange={(e)=>{ const id = e.target.value; updateSlot(i,{ facultyId: id, facultyName: faculty.find((f)=>f.id===id)?.name || "" }); }}><option value="">Batch faculty</option>{faculty.map((f)=><option key={f.id} value={f.id}>{f.name}</option>)}</select></td>
              <td><input value={slot.room} onChange={(e)=>updateSlot(i,{room:e.target.value})} /></td>
              <td><input value={slot.note} onChange={(e)=>updateSlot(i,{note:e.target.value})} /></td>
              <td><button type="button" className="table-link" onClick={()=>removeSlot(i)}>Remove</button></td>
            </tr>)}</tbody>
          </table></div> : <p className="empty-copy">No slots selected.</p>}
        </div>
      </div>
      <div className="form-actions"><button type="button" className="primary-action" disabled={busy} onClick={() => void saveBatch()}>{busy ? "Saving..." : "Save batch"}</button></div>
    </div>}

    <div className="erp-card">
      <div className="erp-card-head">
        <div><h3>Batch sheet / roster</h3><p>Assigned students with live fee summary and movement route. Removing a student removes batch membership only; student/fee/payment data remains intact.</p></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><span className="muted">As of</span><input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} /></label>
          <button type="button" className="secondary-action" onClick={() => void loadRoster(asOf)}>Apply</button>
          {selectedIds.length > 0 && <button type="button" className="primary-action" onClick={() => setBulkOpen(true)}>Shift Selected ({selectedIds.length})</button>}
        </div>
      </div>
      <div className="student-table-wrap"><table className="student-table">
        <thead><tr>
          <th style={{ width: 34 }}>
            <input
              type="checkbox"
              aria-label="Select all students"
              checked={roster.length > 0 && selectedIds.length === roster.length}
              onChange={(e) => setSelectedIds(e.target.checked ? roster.map((row) => row.id) : [])}
            />
          </th>
          <th>#</th><th>Student</th><th>Mobile</th><th>Course</th><th>Batch Movement</th><th>Total Fees</th><th>Paid</th><th>Monthly Due</th><th>Previous Due</th><th>Due Till Now</th><th>Total Due</th><th>Status</th><th>Actions</th>
        </tr></thead>
        <tbody>{roster.map((r) => {
          const badge = movementBadge(r);
          const route = movementRoute(r);
          return <tr key={r.id}>
          <td><input type="checkbox" aria-label={`Select ${r.name}`} checked={selectedIds.includes(r.id)} onChange={(e) => setSelectedIds((prev) => e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id))} /></td>
          <td className="tabular-nums">{r.index}</td>
          <td>
            <b>{r.name}</b>
            {badge && <div style={{ marginTop: 3 }}><span className="status-pill" title={badge.title} style={{ fontSize: 11, fontWeight: 700, background: badge.tone === "shift" ? "#e0e7ff" : "#ccfbf1", color: badge.tone === "shift" ? "#3730a3" : "#115e59", border: `1px solid ${badge.tone === "shift" ? "#818cf8" : "#5eead4"}` }}>{badge.label}</span></div>}
            <div className="muted" style={{ fontSize: 12 }}>{r.studentCode || r.stCode || r.formNo || "—"}</div>
          </td>
          <td className="tabular-nums">{r.mobile ? <a href={`tel:${r.mobile}`} style={{ color: '#1d4ed8', textDecoration: 'none' }}>{r.mobile}</a> : "—"}</td>
          <td>{r.course || "—"}</td>
          <td>
            <span className={`status-pill ${route.tone === "dropout" ? "bad" : route.tone === "rejoin" ? "ok" : ""}`} title={route.detail} style={{ fontSize: 11, ...(route.tone === "shift" ? { background: "#e0e7ff", color: "#3730a3", border: "1px solid #818cf8" } : {}) }}>{route.pill}</span>
            {r.latestMovement && <div style={{ fontSize: 11, marginTop: 3, fontWeight: 600 }}>{route.route}</div>}
            {r.latestMovement?.occurredAt && <div className="muted" style={{ fontSize: 10 }}>{new Date(r.latestMovement.occurredAt).toLocaleDateString("en-GB")}</div>}
            {r.latestMovement && <div className="muted" style={{ fontSize: 10 }} title={route.detail}>{r.latestMovement.remark || "View details on hover"}</div>}
          </td>
          <td className="tabular-nums">{formatINR(r.fee.totalFees ?? r.fee.totalFee)}</td>
          <td className="tabular-nums">{formatINR(r.fee.totalPaid ?? r.fee.paid)}</td>
          <td className="tabular-nums">{formatINR(r.fee.monthlyFeesDue ?? r.fee.monthlyDueCurrent)}<div className="muted" style={{ fontSize: 11 }}>Inst. {r.fee.monthlyInstallment ? formatINR(r.fee.monthlyInstallment) : "—"}</div></td>
          <td className="tabular-nums">{formatINR(r.fee.previousDue ?? r.fee.monthlyDuePrevious)}</td>
          <td className="tabular-nums" style={{ fontWeight: (r.fee.dueTillNow ?? 0) > 0 ? 700 : 400, color: (r.fee.dueTillNow ?? 0) > 0 ? "#b91c1c" : undefined }}>{formatINR(r.fee.dueTillNow ?? r.fee.monthlyDueTotal)}</td>
          <td className="tabular-nums" style={{ fontWeight: (r.fee.totalDueFees ?? r.fee.due) > 0 ? 700 : 400, color: (r.fee.totalDueFees ?? r.fee.due) > 0 ? "#b91c1c" : "#166534" }}>{formatINR(r.fee.totalDueFees ?? r.fee.due)}</td>
          <td><span className={`status-pill ${r.fee.due <= 0 ? "ok" : "warn"}`}>{r.fee.feeStatus}</span></td>
          <td>
            <div className="id-row-action">
              <details className="inline-menu">
                <summary className="table-link" style={{ listStyle: 'none', cursor: 'pointer' }} title="Student actions">⋮</summary>
                <div className="inline-menu-panel">
                  <button type="button" className="table-link" onClick={() => { setActionStudent(r); setCallRemark(''); setMoveRemark(''); setMoveToBatchId(''); }}>Shift Batch</button>
                  <button type="button" className="table-link" onClick={() => { setActionStudent(r); setCallRemark(''); setMoveRemark(''); setMoveToBatchId(''); }}>Drop Out</button>
                  <Link className="table-link" href={`/dashboard/students/${encodeURIComponent(r.stCode || r.id)}`}>Student History</Link>
                  <button type="button" className="table-link" onClick={() => { setActionStudent(r); setCallRemark(''); setMoveRemark(''); setMoveToBatchId(''); }}>Call / Remark</button>
                  <button type="button" className="table-link" onClick={() => void removeFromBatch(r.id, r.name)}>Remove from batch</button>
                </div>
              </details>
            </div>
          </td>
        </tr>;
        })}</tbody>
      </table></div>
      {loading && <p className="empty-copy">Loading roster...</p>}
      {!loading && !roster.length && <p className="empty-copy">No students assigned to this batch yet. Use Students page bulk-assign (select unassigned students) to send them here.</p>}
    </div>

    <div className="erp-card">
      <div className="erp-card-head">
        <div><h3>Batch attendance</h3><p>Mark attendance for assigned students. Saving is additive/upsert by batch+date+subject and does not affect fees/student records.</p></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><span className="muted">Date</span><input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} /></label>
          <button type="button" className="secondary-action" onClick={() => void loadAttendance(attDate)}>Load</button>
        </div>
      </div>
      <div className="filter-row">
        <input className="search-input" placeholder="Subject / session (optional)" value={attSubject} onChange={(e) => setAttSubject(e.target.value)} />
        <input className="search-input" placeholder="Session note (optional)" value={attNote} onChange={(e) => setAttNote(e.target.value)} />
        <button type="button" className="secondary-action" onClick={() => markAll("PRESENT")}>Mark all present</button>
        <button type="button" className="secondary-action" onClick={() => markAll("ABSENT")}>Mark all absent</button>
      </div>
      {attMsg && <p className="toast-message">{attMsg}</p>}
      <div className="student-table-wrap"><table className="student-table">
        <thead><tr><th>#</th><th>Student</th><th>Mobile</th><th>Status</th><th>Remark</th></tr></thead>
        <tbody>{attRows.map((r, i) => <tr key={r.id}>
          <td className="tabular-nums">{i + 1}</td>
          <td><b>{r.name}</b><div className="muted" style={{ fontSize: 12 }}>{r.stCode || "—"}</div></td>
          <td className="tabular-nums">{r.mobile ? <a href={`tel:${r.mobile}`} style={{ color: '#1d4ed8', textDecoration: 'none' }}>{r.mobile}</a> : "—"}</td>
          <td><select value={r.status || "PRESENT"} onChange={(e) => setAttRows((rows) => rows.map((x) => x.id === r.id ? { ...x, status: e.target.value } : x))}><option value="PRESENT">Present</option><option value="ABSENT">Absent</option><option value="LATE">Late</option><option value="LEAVE">Leave</option></select></td>
          <td><input value={r.remark || ""} onChange={(e) => setAttRows((rows) => rows.map((x) => x.id === r.id ? { ...x, remark: e.target.value } : x))} placeholder="Optional remark" /></td>
        </tr>)}</tbody>
      </table></div>
      {!attRows.length && <p className="empty-copy">No students in this batch to mark attendance.</p>}
      <div className="form-actions"><button type="button" className="primary-action" disabled={attBusy || attRows.length === 0} onClick={() => void saveAttendance()}>{attBusy ? "Saving..." : "Save attendance"}</button></div>
    </div>
    {confirmDelete && <div className="id-modal-backdrop" role="dialog" aria-modal="true">
      <div className="id-modal" style={{ maxWidth: 620, width: 'min(96vw, 620px)', padding: 18 }}>
        <div className="erp-card-head">
          <div>
            <h3 style={{ margin: 0 }}>Delete batch {data.code}?</h3>
            <p style={{ margin: '4px 0 0' }}>The batch and its timetable slots are removed. No student record is deleted.</p>
          </div>
          <button type="button" className="id-modal-close" disabled={busy} onClick={() => { setConfirmDelete(false); setDeleteError(''); }}>×</button>
        </div>
        <div style={{ display: 'grid', gap: 6, margin: '12px 0', fontSize: 13 }}>
          <div><b>Batch Code:</b> {data.code || '—'}</div>
          <div><b>Batch Name:</b> {data.name || '—'}</div>
          <div><b>Course:</b> {data.courseCode ? `${data.courseCode} — ${data.courseName}` : 'No course linked'}</div>
          <div><b>Series released:</b> {[...new Set((data.schedule || []).map((slot) => String(slot.series || '').trim().toUpperCase()).filter(Boolean))].join(', ') || '—'} (immediately available)</div>
          <div><b>Students assigned:</b> {roster.length}</div>
        </div>
        <p style={{ margin: '0 0 12px', padding: '10px 12px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12.5, lineHeight: 1.5 }}>
          Deleting this batch will <b>NOT</b> delete any student data, fees, receipts, attendance history or movement history. The {roster.length} student(s) will simply be unassigned from this batch, and all its slots will become immediately available to create again.
        </p>
        {deleteError && <p className="form-error">{deleteError}</p>}
        <div className="form-actions">
          <button type="button" className="primary-action danger-action" disabled={busy} onClick={() => void confirmDeleteBatch()}>{busy ? 'Deleting...' : 'Confirm Delete Batch'}</button>
          <button type="button" className="secondary-action" disabled={busy} onClick={() => { setConfirmDelete(false); setDeleteError(''); }}>Cancel</button>
        </div>
      </div>
    </div>}

    {actionStudent && <div className="erp-card" style={{ border: '2px solid #2563eb' }}>
      <div className="erp-card-head">
        <div>
          <h3 style={{ margin: 0 }}>Student actions — {actionStudent.name}</h3>
          <p style={{ margin: '4px 0 0' }}>{actionStudent.stCode || '—'} · {actionStudent.mobile || 'No mobile'} · {actionStudent.course || '—'}</p>
        </div>
        <button type="button" className="secondary-action" onClick={() => setActionStudent(null)}>Close</button>
      </div>

      <div className="student-form-grid">
        <div className="erp-card" style={{ margin: 0 }}>
          <h4 style={{ marginTop: 0 }}>Call / remark</h4>
          <p className="muted" style={{ marginTop: 0 }}>Click mobile to call. Save calling remark to student profile.</p>
          <p>{actionStudent.mobile ? <a className="primary-action" href={`tel:${actionStudent.mobile}`}>Call {actionStudent.mobile}</a> : <span className="muted">No mobile number</span>}</p>
          <label>Calling remark<textarea rows={3} value={callRemark} onChange={(e) => setCallRemark(e.target.value)} placeholder="What happened on the call..." /></label>
          <div className="form-actions"><button type="button" className="primary-action" disabled={actionBusy || !callRemark.trim()} onClick={() => void saveCallRemark()}>Save remark</button></div>
        </div>

        <div className="erp-card" style={{ margin: 0 }}>
          <h4 style={{ marginTop: 0 }}>Batch movement / dropout</h4>
          <p className="muted" style={{ marginTop: 0 }}>Movement keeps student, fee, payment, and attendance records intact.</p>
          <label>Target batch (for transfer/rejoin)
            <select value={moveToBatchId} onChange={(e) => setMoveToBatchId(e.target.value)}>
              <option value="">Select batch</option>
              {allBatches.filter((b) => b.id !== batch.id).map((b) => <option key={b.id} value={b.id}>{formatBatchOptionLabel(b)}</option>)}
            </select>
          </label>
          <label>Remark (required, min 3 characters)<textarea rows={2} value={moveRemark} onChange={(e) => setMoveRemark(e.target.value)} placeholder="Reason / note" /></label>
          <div className="muted" style={{ fontSize: 11, marginTop: -4 }}>Selected destination is used by Shift Batch. Drop Out does not need a batch.</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="primary-action" disabled={actionBusy || moveRemark.trim().length < 3 || !moveToBatchId} onClick={() => void doMovement('TRANSFERRED')}>{actionBusy ? 'Saving...' : 'Shift Batch'}</button>
            <button type="button" className="secondary-action danger-action" disabled={actionBusy || moveRemark.trim().length < 3} onClick={() => void doMovement('DROPPED_OUT')}>Mark Dropout</button>
          </div>
        </div>
      </div>
    </div>}

    {bulkOpen && <div className="erp-card" style={{ border: '2px solid #2563eb' }}>
      <div className="erp-card-head">
        <div>
          <h3 style={{ margin: 0 }}>Shift selected students ({selectedIds.length})</h3>
          <p style={{ margin: '4px 0 0' }}>They leave this batch and appear only in the destination batch. Fees, payments and history stay intact.</p>
        </div>
        <button type="button" className="secondary-action" onClick={() => setBulkOpen(false)}>Close</button>
      </div>
      <div className="student-form-grid">
        <label>Destination batch
          <select value={bulkTargetId} onChange={(e) => setBulkTargetId(e.target.value)}>
            <option value="">Select batch</option>
            {allBatches.filter((b) => b.id !== batch.id).map((b) => <option key={b.id} value={b.id}>{formatBatchOptionLabel(b)}</option>)}
          </select>
        </label>
        <label>Remark (required, min 3 characters)
          <textarea rows={2} value={bulkRemark} onChange={(e) => setBulkRemark(e.target.value)} placeholder="Reason for shifting these students" />
        </label>
      </div>
      <div className="form-actions">
        <button type="button" className="primary-action" disabled={bulkBusy || !bulkTargetId || bulkRemark.trim().length < 3} onClick={() => void shiftSelected()}>{bulkBusy ? 'Shifting...' : `Shift Selected (${selectedIds.length})`}</button>
      </div>
    </div>}
  </section>;
}
