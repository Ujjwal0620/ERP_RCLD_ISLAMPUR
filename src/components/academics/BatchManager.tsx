"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import WeeklyTimetableGrid, {
  selectionKey,
  type OccupiedEntry,
} from "@/components/academics/WeeklyTimetableGrid";
import {
  expandSeriesToScheduleSlots,
  formatSeriesPairLabel,
  getSeriesPair,
  listSeriesPairs,
  type SlotColumn,
} from "@/lib/timetable";

type CourseOption = { code: string; name: string };
type FacultyOption = { id: string; name: string };
type Slot = {
  day: string;
  startTime: string;
  endTime: string;
  room: string;
  note: string;
  workArea?: string;
  series?: string;
  facultyId?: string;
  facultyName?: string;
};
export type BatchRow = {
  id: string;
  code: string;
  name: string;
  courseCode: string;
  courseName: string;
  facultyId: string;
  facultyName: string;
  startDate: string;
  endDate: string;
  capacity: number;
  status: string;
  room: string;
  notes: string;
  schedule: Slot[];
  active: boolean;
  students: number;
};

type FormState = {
  code: string;
  name: string;
  courseCode: string;
  facultyId: string;
  startDate: string;
  endDate: string;
  capacity: number;
  status: "PLANNED" | "ACTIVE" | "COMPLETED" | "CANCELLED";
  room: string;
  notes: string;
  schedule: Slot[];
};

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const blank = (): FormState => ({
  code: "",
  name: "",
  courseCode: "",
  facultyId: "",
  startDate: "",
  endDate: "",
  capacity: 0,
  status: "PLANNED",
  room: "",
  notes: "",
  schedule: [],
});
const emptySlot = (): Slot => ({
  day: "Monday",
  startTime: "09:00",
  endTime: "10:00",
  room: "",
  note: "",
  workArea: "",
  series: "",
  facultyId: "",
  facultyName: "",
});

export default function BatchManager({
  initialBatches,
  courses,
  faculty,
}: {
  initialBatches: BatchRow[];
  courses: CourseOption[];
  faculty: FacultyOption[];
}) {
  const router = useRouter();
  const [batches, setBatches] = useState<BatchRow[]>(initialBatches);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tab, setTab] = useState<"batches" | "timetable">("batches");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(blank());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [detail, setDetail] = useState<BatchRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BatchRow | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [occupied, setOccupied] = useState<Record<string, OccupiedEntry>>({});
  const [occupiedLoading, setOccupiedLoading] = useState(false);
  const [singleSlotMode, setSingleSlotMode] = useState(false);

  useEffect(() => {
    setBatches(initialBatches);
  }, [initialBatches]);

  // Lock background scrolling while the batch form is open. Only the modal body
  // scrolls; the header and the Save/Cancel footer stay pinned.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  async function loadOccupied(excludeId?: string | null) {
    setOccupiedLoading(true);
    try {
      const qs = excludeId ? `?excludeId=${encodeURIComponent(excludeId)}` : "";
      const res = await fetch(`/api/batches/occupied${qs}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        occupied?: Record<string, OccupiedEntry>;
      };
      if (res.ok && data.occupied) setOccupied(data.occupied);
    } finally {
      setOccupiedLoading(false);
    }
  }

  useEffect(() => {
    void loadOccupied(editing);
  }, [editing, open, tab]);

  const filtered = useMemo(
    () =>
      batches.filter((b) => {
        if (statusFilter !== "all" && b.status !== statusFilter) return false;
        const q = query.trim().toLowerCase();
        if (!q) return true;
        return [
          b.code,
          b.name,
          b.courseCode,
          b.courseName,
          b.facultyName,
          b.room,
          b.status,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q);
      }),
    [batches, query, statusFilter],
  );

  const stats = useMemo(
    () => ({
      total: batches.length,
      active: batches.filter((b) => b.status === "ACTIVE" && b.active).length,
      planned: batches.filter((b) => b.status === "PLANNED").length,
      students: batches.reduce((s, b) => s + (b.students || 0), 0),
    }),
    [batches],
  );

  function openCreate() {
    setEditing(null);
    setForm(blank());
    setMessage("");
    setOpen(true);
  }
  function openEdit(b: BatchRow) {
    setEditing(b.id);
    setForm({
      code: b.code,
      name: b.name,
      courseCode: b.courseCode,
      facultyId: b.facultyId,
      startDate: b.startDate || "",
      endDate: b.endDate || "",
      capacity: b.capacity || 0,
      status: (b.status as FormState["status"]) || "PLANNED",
      room: b.room || "",
      notes: b.notes || "",
      schedule: Array.isArray(b.schedule)
        ? b.schedule.map((s) => ({ ...emptySlot(), ...s }))
        : [],
    });
    setMessage("");
    setOpen(true);
  }

  async function refresh() {
    const res = await fetch("/api/batches?includeArchived=1", {
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as { items?: BatchRow[] };
    if (res.ok && Array.isArray(data.items)) setBatches(data.items);
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const payload = {
        ...form,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        courseCode: form.courseCode.trim().toUpperCase(),
        schedule: form.schedule.filter(
          (s) => s.day && s.startTime && s.endTime,
        ),
      };
      const res = await fetch(
        editing ? `/api/batches/${editing}` : "/api/batches",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const raw = await res.text();
      let data: {
        ok?: boolean;
        error?: string;
        issues?: unknown;
        code?: string;
        conflicts?: Array<Record<string, unknown>>;
        id?: string;
      } = {};
      try {
        data = JSON.parse(raw) as typeof data;
      } catch {
        /* non-json response */
      }
      if (!res.ok || !data.ok) {
        const detail = data.issues ? ` (${JSON.stringify(data.issues)})` : "";
        const msg =
          data.error ||
          (raw && !raw.startsWith("<") ? raw.slice(0, 200) : "") ||
          `BATCH_SAVE_FAILED (HTTP ${res.status})`;
        throw new Error(msg + detail);
      }
      setOpen(false);
      setEditing(null);
      setMessage(
        editing
          ? "Batch updated. New timetable slots are locked and released series are free again."
          : `Batch created as ${String((data as { code?: string }).code || "auto code")}.`,
      );
      await Promise.all([refresh(), loadOccupied(null)]);
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "BATCH_SAVE_FAILED");
    } finally {
      setBusy(false);
    }
  }

  function removeBatch(b: BatchRow) {
    setDeleteTarget(b);
    setDeleteError("");
  }

  async function confirmDelete() {
    const b = deleteTarget;
    if (!b) return;
    setBusy(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/batches/${b.id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Could not delete batch (HTTP ${res.status}).`);
      }
      setDeleteTarget(null);
      setDetail((prev) => (prev?.id === b.id ? null : prev));
      setBatches((prev) => prev.filter((row) => row.id !== b.id));
      setMessage(
        data.message || `${b.code} deleted. Student/fee data preserved.`,
      );
      await Promise.all([refresh(), loadOccupied(null)]);
      router.refresh();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Could not delete batch.");
    } finally {
      setBusy(false);
    }
  }

  function updateSlot(index: number, patch: Partial<Slot>) {
    setForm((f) => ({
      ...f,
      schedule: f.schedule.map((s, i) =>
        i === index ? { ...s, ...patch } : s,
      ),
    }));
  }
  function addSlot() {
    setForm((f) => ({ ...f, schedule: [...f.schedule, emptySlot()] }));
  }
  function removeSlot(index: number) {
    setForm((f) => ({
      ...f,
      schedule: f.schedule.filter((_, i) => i !== index),
    }));
  }

  function toggleSeries(seriesCode: string) {
    const code = String(seriesCode || "").trim().toUpperCase();
    if (!code) return;
    setForm((f) => {
      const has = f.schedule.some((s) => String(s.series || "").trim().toUpperCase() === code);
      if (has) {
        return { ...f, schedule: f.schedule.filter((s) => String(s.series || "").trim().toUpperCase() !== code) };
      }
      const pair = getSeriesPair(code);
      if (!pair) return f;
      const batchFacultyName = faculty.find((x) => x.id === f.facultyId)?.name || "";
      const newSlots: Slot[] = pair.slots.map((s) => ({
        day: s.day,
        startTime: s.time,
        endTime: s.time,
        room: f.room || "",
        note: "",
        workArea: s.slot,
        series: s.series,
        facultyId: f.facultyId || "",
        facultyName: batchFacultyName,
      }));
      return { ...f, schedule: [...f.schedule, ...newSlots] };
    });
  }

  // Legacy per-cell toggle: pair mode toggles whole series; single-slot mode toggles one cell.
  function toggleGridSlot(sel: { day: string; time: string; hour: number; workArea: SlotColumn; series: string }) {
    if (!singleSlotMode) {
      toggleSeries(sel.series);
      return;
    }
    setForm((f) => {
      const k = selectionKey({ day: sel.day, time: sel.time, workArea: sel.workArea });
      const exists = f.schedule.some((s) => selectionKey({ day: s.day, time: s.startTime, workArea: s.workArea || "" }) === k);
      if (exists) {
        return { ...f, schedule: f.schedule.filter((s) => selectionKey({ day: s.day, time: s.startTime, workArea: s.workArea || "" }) !== k) };
      }
      const batchFacultyName = faculty.find((x) => x.id === f.facultyId)?.name || "";
      return {
        ...f,
        schedule: [...f.schedule, {
          day: sel.day,
          startTime: sel.time,
          endTime: sel.time,
          room: f.room || "",
          note: "",
          workArea: sel.workArea,
          series: String(sel.series || "").toUpperCase(),
          facultyId: f.facultyId || "",
          facultyName: batchFacultyName,
        }],
      };
    });
  }

  const selectedSeriesCodes = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of form.schedule) {
      const code = String(s.series || "").trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      // Only count series that resolve to a full pair (defensive).
      if (!getSeriesPair(code)) continue;
      seen.add(code);
      out.push(code);
    }
    return out;
  }, [form.schedule]);

  const selectedKeys = useMemo(
    () =>
      form.schedule
        .filter((s) => s.day && s.startTime && s.workArea)
        .map((s) =>
          selectionKey({
            day: s.day,
            time: s.startTime,
            workArea: s.workArea || "",
          }),
        ),
    [form.schedule],
  );

  const allSeriesOptions = useMemo(() => listSeriesPairs(), []);

  return (
    <section className="page-stack">
      <div className="metric-grid">
        <div className="metric-card">
          <span>Total batches</span>
          <b>{stats.total}</b>
        </div>
        <div className="metric-card">
          <span>Active</span>
          <b>{stats.active}</b>
        </div>
        <div className="metric-card">
          <span>Planned</span>
          <b>{stats.planned}</b>
        </div>
        <div className="metric-card">
          <span>Students assigned</span>
          <b>{stats.students}</b>
        </div>
      </div>

      <div className="erp-card">
        <div className="erp-card-head">
          <div>
            <h2>Batches & Timetable</h2>
            <p>
              Manage batches, assign course/faculty, and plan weekly schedule
              slots. Deleting a batch detaches its students from that batch only
              — fees, payments, attendance and history are kept.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={
                tab === "batches" ? "primary-action" : "secondary-action"
              }
              onClick={() => setTab("batches")}
            >
              Batches
            </button>
            <button
              type="button"
              className={
                tab === "timetable" ? "primary-action" : "secondary-action"
              }
              onClick={() => setTab("timetable")}
            >
              Weekly Timetable
            </button>
            {tab === "batches" && (
              <button
                type="button"
                className="primary-action"
                onClick={openCreate}
              >
                Add Batch
              </button>
            )}
          </div>
        </div>

        {message && <p className="toast-message">{message}</p>}

        {tab === "batches" && (
          <>
            <div className="filter-row">
              <input
                className="search-input"
                placeholder="Search batch, course, faculty, room..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select
                className="filter-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="PLANNED">Planned</option>
                <option value="ACTIVE">Active</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled/Archived</option>
              </select>
            </div>
            <div className="student-table-wrap">
              <table className="student-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Batch</th>
                    <th>Course</th>
                    <th>Faculty</th>
                    <th>Schedule</th>
                    <th>Capacity</th>
                    <th>Students</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <span className="code-badge">{b.code}</span>
                      </td>
                      <td>
                        <b>{b.name}</b>
                        {b.room ? (
                          <div className="muted" style={{ fontSize: 12 }}>
                            Room: {b.room}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {b.courseCode ? (
                          <>
                            <span className="code-badge">{b.courseCode}</span>{" "}
                            <span className="muted">{b.courseName}</span>
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        {b.facultyName || (
                          <span className="muted">Unassigned</span>
                        )}
                      </td>
                      <td className="tabular-nums">
                        {b.schedule?.length
                          ? `${b.schedule.length} slot(s)`
                          : "—"}
                        {b.startDate ? (
                          <div className="muted" style={{ fontSize: 12 }}>
                            {b.startDate}
                            {b.endDate ? ` → ${b.endDate}` : ""}
                          </div>
                        ) : null}
                      </td>
                      <td className="tabular-nums">{b.capacity || "—"}</td>
                      <td className="tabular-nums">{b.students}</td>
                      <td>
                        <span
                          className={`status-pill ${b.status === "ACTIVE" ? "ok" : b.status === "PLANNED" ? "warn" : "bad"}`}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td>
                        <div className="id-row-action">
                          <Link
                            className="table-link"
                            href={`/dashboard/batches/${b.id}`}
                          >
                            Open
                          </Link>
                          <button
                            type="button"
                            className="table-link"
                            onClick={() => setDetail(b)}
                          >
                            View
                          </button>
                          <button
                            type="button"
                            className="table-link"
                            onClick={() => openEdit(b)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="table-link"
                            disabled={busy}
                            onClick={() => void removeBatch(b)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!filtered.length && (
              <p className="empty-copy">
                {batches.length
                  ? "No batches match this filter."
                  : "No batches yet. Create the first batch."}
              </p>
            )}
          </>
        )}

        {tab === "timetable" && (
          <div>
            <p className="muted" style={{ margin: "0 0 12px" }}>
              Live weekly timetable chart (Excel-style). Occupied cells are
              locked based on active batch slot assignments.
            </p>
            <WeeklyTimetableGrid
              occupied={occupied}
              readOnly
              title="WEEKLY BATCH TIMETABLE"
              subtitle="RCLD / ISLAMPUR CENTER  |  1HR CLASSES  |  THEORY + LAB WORK AREA"
            />
          </div>
        )}
      </div>

      {detail && (
        <div className="id-modal-backdrop">
          <div
            className="id-modal"
            style={{ maxWidth: 900, width: "min(96vw, 900px)" }}
          >
            <div className="erp-card-head">
              <div>
                <h3>
                  {detail.code} — {detail.name}
                </h3>
                <p>
                  {detail.courseCode
                    ? `${detail.courseCode} · ${detail.courseName}`
                    : "No course linked"}{" "}
                  {detail.facultyName ? `· Faculty: ${detail.facultyName}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="id-modal-close"
                onClick={() => setDetail(null)}
              >
                ×
              </button>
            </div>
            <div className="metric-grid" style={{ marginBottom: 12 }}>
              <div className="metric-card">
                <span>Status</span>
                <b>{detail.status}</b>
              </div>
              <div className="metric-card">
                <span>Capacity</span>
                <b>{detail.capacity || "—"}</b>
              </div>
              <div className="metric-card">
                <span>Students</span>
                <b>{detail.students}</b>
              </div>
              <div className="metric-card">
                <span>Slots</span>
                <b>{detail.schedule?.length || 0}</b>
              </div>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              <div>
                <b>Room:</b> {detail.room || "—"} &nbsp; <b>Dates:</b>{" "}
                {detail.startDate || "—"} to {detail.endDate || "—"}
              </div>
              {detail.notes && (
                <div>
                  <b>Notes:</b> {detail.notes}
                </div>
              )}
              <div>
                <b>Schedule slots</b>
                {detail.schedule?.length ? (
                  <div className="student-table-wrap" style={{ marginTop: 8 }}>
                    <table className="student-table">
                      <thead>
                        <tr>
                          <th>Day</th>
                          <th>Start</th>
                          <th>End</th>
                          <th>Room</th>
                          <th>Note</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.schedule.map((s, i) => (
                          <tr key={i}>
                            <td>{s.day}</td>
                            <td>{s.startTime}</td>
                            <td>{s.endTime}</td>
                            <td>{s.room || "—"}</td>
                            <td>{s.note || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted">No schedule slots added.</p>
                )}
              </div>
            </div>
            <div className="form-actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="secondary-action"
                onClick={() => {
                  setDetail(null);
                  openEdit(detail);
                }}
              >
                Edit batch
              </button>
              <button
                type="button"
                className="secondary-action"
                onClick={() => setDetail(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="id-modal-backdrop" role="dialog" aria-modal="true">
          <div
            className="id-modal"
            style={{ maxWidth: 620, width: "min(96vw, 620px)", padding: 18 }}
          >
            <div className="erp-card-head">
              <div>
                <h3 style={{ margin: 0 }}>
                  Delete batch {deleteTarget.code}?
                </h3>
                <p style={{ margin: "4px 0 0" }}>
                  The batch and its timetable slots are removed. No student
                  record is deleted.
                </p>
              </div>
              <button
                type="button"
                className="id-modal-close"
                disabled={busy}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError("");
                }}
              >
                ×
              </button>
            </div>

            <div style={{ display: "grid", gap: 6, margin: "12px 0", fontSize: 13 }}>
              <div><b>Batch Code:</b> {deleteTarget.code || "—"}</div>
              <div><b>Batch Name:</b> {deleteTarget.name || "—"}</div>
              <div>
                <b>Course:</b>{" "}
                {deleteTarget.courseCode
                  ? `${deleteTarget.courseCode} — ${deleteTarget.courseName}`
                  : "No course linked"}
              </div>
              <div>
                <b>Series released:</b>{" "}
                {(() => {
                  const series = [
                    ...new Set(
                      (deleteTarget.schedule || [])
                        .map((slot) => String(slot.series || "").trim().toUpperCase())
                        .filter(Boolean),
                    ),
                  ];
                  return series.length ? `${series.join(", ")} (immediately available)` : "—";
                })()}
              </div>
              <div>
                <b>Students assigned:</b> {deleteTarget.students}
              </div>
            </div>

            <p
              style={{
                margin: "0 0 12px",
                padding: "10px 12px",
                background: "#f1f5f9",
                border: "1px solid #cbd5e1",
                borderRadius: 6,
                fontSize: 12.5,
                lineHeight: 1.5,
              }}
            >
              Deleting this batch will <b>NOT</b> delete any student data, fees,
              receipts, attendance history or movement history. The{" "}
              {deleteTarget.students} student(s) will simply be unassigned from
              this batch, and all its slots will become immediately available to
              create again.
            </p>

            {deleteError && <p className="form-error">{deleteError}</p>}

            <div className="form-actions">
              <button
                type="button"
                className="primary-action danger-action"
                disabled={busy}
                onClick={() => void confirmDelete()}
              >
                {busy ? "Deleting..." : "Confirm Delete Batch"}
              </button>
              <button
                type="button"
                className="secondary-action"
                disabled={busy}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError("");
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="id-modal-backdrop">
          <div
            className="id-modal batch-form-modal"
            style={{ maxWidth: 1100, width: "min(96vw, 1100px)" }}
          >
            <div className="erp-card-head batch-form-head">
              <div>
                <h3>{editing ? "Edit batch" : "Create batch"}</h3>
                <p>
                  Batch master data is saved safely. No student records are
                  deleted/overwritten. New batches start with 0 students.
                </p>
              </div>
              <button
                type="button"
                className="id-modal-close"
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="batch-form-body">
              <div className="student-form-grid">
                <label>
                  Batch code
                  <input
                    value={form.code}
                    onChange={(e) =>
                      setForm({ ...form, code: e.target.value.toUpperCase() })
                    }
                    placeholder="Auto if blank (e.g. DCA-APR-26-A)"
                  />
                  {editing && (
                    <span className="muted" style={{ fontSize: 11 }}>
                      Renaming the code updates every assigned student badge and
                      roster automatically.
                    </span>
                  )}
                </label>
                <label>
                  Batch name
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Batch name"
                  />
                </label>
                <label>
                  Course
                  <select
                    value={form.courseCode}
                    onChange={(e) =>
                      setForm({ ...form, courseCode: e.target.value })
                    }
                  >
                    <option value="">No course linked</option>
                    {courses.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Faculty
                  <select
                    value={form.facultyId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const nextName = faculty.find((f) => f.id === nextId)?.name || "";
                      setForm((prev) => ({
                        ...prev,
                        facultyId: nextId,
                        // Keep per-slot overrides, but sync slots that were using the
                        // previous batch-level faculty (or were unset) to the new one.
                        schedule: prev.schedule.map((s) => {
                          const prevBatchName = faculty.find((f) => f.id === prev.facultyId)?.name || "";
                          const isDefault = !s.facultyId || s.facultyId === prev.facultyId || s.facultyName === prevBatchName;
                          return isDefault ? { ...s, facultyId: nextId, facultyName: nextName } : s;
                        }),
                      }));
                    }}
                  >
                    <option value="">Unassigned</option>
                    {faculty.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <span className="muted" style={{ fontSize: 11 }}>Applied to both Theory and Lab slots by default (per-slot override below).</span>
                </label>
                <label>
                  Status
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as FormState["status"],
                      })
                    }
                  >
                    <option value="PLANNED">Planned</option>
                    <option value="ACTIVE">Active</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </label>
                <label>
                  Capacity
                  <input
                    type="number"
                    min={0}
                    value={form.capacity}
                    onChange={(e) =>
                      setForm({ ...form, capacity: Number(e.target.value) })
                    }
                  />
                </label>
                <label>
                  Start date
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) =>
                      setForm({ ...form, startDate: e.target.value })
                    }
                  />
                </label>
                <label>
                  End date
                  <input
                    type="date"
                    value={form.endDate}
                    onChange={(e) =>
                      setForm({ ...form, endDate: e.target.value })
                    }
                  />
                </label>
                <label>
                  Default room
                  <input
                    value={form.room}
                    onChange={(e) => setForm({ ...form, room: e.target.value })}
                    placeholder="Room / lab"
                  />
                </label>
                <label className="form-full">
                  Notes
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) =>
                      setForm({ ...form, notes: e.target.value })
                    }
                    placeholder="Internal notes"
                  />
                </label>
              </div>

              <div style={{ marginTop: 16 }}>
                <div className="erp-card-head" style={{ marginBottom: 8 }}>
                  <div>
                    <h4 style={{ margin: 0 }}>
                      Weekly series / time slot selection (Theory + Lab pair)
                    </h4>
                    <p style={{ margin: 0 }}>
                      Click any <b>Theory</b>, <b>Lab</b> or <b>Robotics (2H)</b> cell to select the full paired series. Occupied A/B/C/R slots are locked; School (S) slots allow concurrent batches with different teachers.
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    {occupiedLoading && <span className="muted">Loading occupied slots…</span>}
                    <span className="status-pill ok" style={{ whiteSpace: "nowrap" }}>
                      {selectedSeriesCodes.length} series selected ({selectedSeriesCodes.length * 2} hourly slots: {selectedSeriesCodes.length} Theory + {selectedSeriesCodes.length} Lab)
                    </span>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap", marginBottom: 10 }}>
                  <label style={{ minWidth: 420, flex: "1 1 420px" }}>
                    <span className="muted" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>Quick add by series (auto-selects Theory + Lab)</span>
                    <select
                      className="filter-select"
                      defaultValue=""
                      onChange={(e) => {
                        const v = e.target.value;
                        if (!v) return;
                        toggleSeries(v);
                        e.currentTarget.value = "";
                      }}
                    >
                      <option value="">Select series… (selecting adds BOTH Theory + Lab)</option>
                      {allSeriesOptions.map((p) => {
                        const selected = selectedSeriesCodes.includes(p.series);
                        const isSchool = /^S\d+/i.test(p.series);
                        const occ = isSchool ? undefined : (
                          occupied[selectionKey({ day: p.theorySlot.day, time: p.theorySlot.time, workArea: p.theorySlot.slot })]
                          || occupied[selectionKey({ day: p.labSlot.day, time: p.labSlot.time, workArea: p.labSlot.slot })]
                        );
                        const schoolInfo = isSchool ? (
                          occupied[selectionKey({ day: p.theorySlot.day, time: p.theorySlot.time, workArea: p.theorySlot.slot })]
                          || occupied[selectionKey({ day: p.labSlot.day, time: p.labSlot.time, workArea: p.labSlot.slot })]
                        ) : undefined;
                        return (
                          <option key={p.series} value={p.series} disabled={!!occ && !selected}>
                            {formatSeriesPairLabel(p.series)}{occ && !selected ? ` — OCCUPIED (${occ.batchCode})` : isSchool && schoolInfo?.count ? ` — ${schoolInfo.count} concurrent batch(es)` : selected ? " — selected (click to remove)" : ""}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <button type="button" className="secondary-action" onClick={addSlot}>+ Add manual row</button>
                </div>

                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8, padding: "8px 10px", border: "1px solid #dbe3ee", borderRadius: 10, background: "#f8fafc" }}>
                  <strong style={{ fontSize: 12, color: "#0f2745" }}>Selected Time Slots: {form.schedule.length}</strong>
                  <span style={{ fontSize: 12, color: "#64748b" }}>({selectedSeriesCodes.length} series)</span>
                  <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 700, marginLeft: 8 }}>
                    <input type="checkbox" checked={singleSlotMode} onChange={(e) => setSingleSlotMode(e.target.checked)} />
                    Single Slot Mode (allows non-paired/odd slots)
                  </label>
                  <button type="button" className="secondary-action" style={{ marginLeft: "auto", padding: "4px 10px" }} onClick={() => setForm((f) => ({ ...f, schedule: [] }))} disabled={!form.schedule.length}>Clear All</button>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10, maxHeight: 110, overflowY: "auto" }}>
                  {form.schedule
                    .slice()
                    .sort((a, b) => `${a.day}-${a.startTime}-${String(a.workArea || "")}`.localeCompare(`${b.day}-${b.startTime}-${String(b.workArea || "")}`))
                    .map((slot, i) => {
                      const k = selectionKey({ day: slot.day, time: slot.startTime, workArea: slot.workArea || "" });
                      return (
                        <span key={`${k}-${i}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 8px", borderRadius: 999, background: "#e8f1ff", border: "1px solid #bfd7ff", fontSize: 11, fontWeight: 700, color: "#17345c" }}>
                          {String(slot.day).slice(0, 3)} {slot.startTime} · {slot.series || slot.workArea || "Slot"}
                          <button type="button" aria-label={`Remove ${k}`} onClick={() => setForm((f) => ({ ...f, schedule: f.schedule.filter((x) => selectionKey({ day: x.day, time: x.startTime, workArea: x.workArea || "" }) !== k) }))} style={{ border: 0, background: "transparent", cursor: "pointer", color: "#334155", fontWeight: 900 }}>×</button>
                        </span>
                      );
                    })}
                  {!form.schedule.length ? <span className="muted" style={{ fontSize: 12 }}>No slots selected yet.</span> : null}
                </div>

                <WeeklyTimetableGrid
                  occupied={occupied}
                  selectedKeys={selectedKeys}
                  selectedSeries={singleSlotMode ? [] : selectedSeriesCodes}
                  onToggleSeries={singleSlotMode ? undefined : toggleSeries}
                  onToggle={toggleGridSlot}
                  title="STEP 01 — WEEKLY SERIES / TIME SLOT SELECTION"
                  subtitle={singleSlotMode ? "Single Slot Mode: click any cell to select/unselect that slot. A/B/C/R slots are exclusive; School S slots allow concurrent batches." : "Click any Theory, Lab or Robotics cell to select the full 2-hour pair. A/B/C/R exclusivity is enforced; School S allows concurrent batches."}
                />

                <div style={{ marginTop: 12 }}>
                  <h4 style={{ margin: "0 0 8px" }}>Selected series (paired Theory + Lab)</h4>
                  {selectedSeriesCodes.length ? (
                    <div className="student-table-wrap" style={{ marginBottom: 12 }}>
                      <table className="student-table">
                        <thead>
                          <tr>
                            <th>Series</th>
                            <th>Day</th>
                            <th>Theory</th>
                            <th>Lab (Auto-selected)</th>
                            <th>Combined</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedSeriesCodes.map((code) => {
                            const pair = getSeriesPair(code);
                            if (!pair) return null;
                            return (
                              <tr key={code}>
                                <td><span className="code-badge">{pair.series}</span></td>
                                <td>{pair.day}</td>
                                <td>{pair.theorySlot.time} <span className="muted">({pair.theorySlot.slot})</span></td>
                                <td>{pair.labSlot.time} <span className="muted">({pair.labSlot.slot})</span> <span className="status-pill ok" style={{ marginLeft: 6, fontSize: 10 }}>Auto</span></td>
                                <td className="tabular-nums">{pair.combinedTimeRange}</td>
                                <td><button type="button" className="table-link" onClick={() => toggleSeries(code)}>Remove</button></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : <p className="empty-copy" style={{ marginBottom: 10 }}>No series selected. Click a grid cell or use the dropdown above.</p>}

                  <h4 style={{ margin: "0 0 8px" }}>Day-wise faculty / slot rows (saved)</h4>
                  <p className="muted" style={{ margin: "0 0 8px", fontSize: 12 }}>
                    Each selected series saves <b>2 slot rows</b> (Theory + Lab). The batch-level faculty is applied to both by default; you can override a specific slot&apos;s faculty if needed.
                  </p>
                  {form.schedule.length ? (
                    <div className="student-table-wrap">
                      <table className="student-table">
                        <thead>
                          <tr>
                            <th>Day</th>
                            <th>Time / Start</th>
                            <th>End</th>
                            <th>Work area</th>
                            <th>Series</th>
                            <th>Faculty (this day)</th>
                            <th>Room</th>
                            <th>Note</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {form.schedule.map((slot, i) => (
                            <tr key={i}>
                              <td>
                                <select
                                  value={slot.day}
                                  onChange={(e) =>
                                    updateSlot(i, { day: e.target.value })
                                  }
                                >
                                  {DAYS.map((d) => (
                                    <option key={d} value={d}>
                                      {d}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <input
                                  value={slot.startTime}
                                  onChange={(e) =>
                                    updateSlot(i, { startTime: e.target.value })
                                  }
                                  placeholder="9:00 AM – 10:00 AM / 09:00"
                                />
                              </td>
                              <td>
                                <input
                                  value={slot.endTime}
                                  onChange={(e) =>
                                    updateSlot(i, { endTime: e.target.value })
                                  }
                                  placeholder="End"
                                />
                              </td>
                              <td>
                                <input
                                  value={slot.workArea || ""}
                                  onChange={(e) =>
                                    updateSlot(i, { workArea: e.target.value })
                                  }
                                  placeholder="T1/T2/L1/L2"
                                />
                              </td>
                              <td>
                                <input
                                  value={slot.series || ""}
                                  onChange={(e) =>
                                    updateSlot(i, { series: e.target.value })
                                  }
                                  placeholder="A1/S1/C1"
                                />
                              </td>
                              <td>
                                <select
                                  value={slot.facultyId || ""}
                                  onChange={(e) => {
                                    const id = e.target.value;
                                    updateSlot(i, {
                                      facultyId: id,
                                      facultyName:
                                        faculty.find((f) => f.id === id)?.name || "",
                                    });
                                  }}
                                >
                                  <option value="">Batch faculty</option>
                                  {faculty.map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.name}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <input
                                  value={slot.room}
                                  onChange={(e) =>
                                    updateSlot(i, { room: e.target.value })
                                  }
                                  placeholder="Room"
                                />
                              </td>
                              <td>
                                <input
                                  value={slot.note}
                                  onChange={(e) =>
                                    updateSlot(i, { note: e.target.value })
                                  }
                                  placeholder="Optional note"
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="table-link"
                                  onClick={() => removeSlot(i)}
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="empty-copy">
                      No slots yet. Click the timetable cells above or add a
                      manual slot.
                    </p>
                  )}
                </div>
              </div>

              {message && <p className="form-error">{message}</p>}
            </div>
            <div className="form-actions batch-form-actions">
              <button
                type="button"
                className="primary-action"
                disabled={busy}
                onClick={() => void save()}
              >
                {busy ? "Saving..." : "Save batch"}
              </button>
              <button
                type="button"
                className="secondary-action"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
