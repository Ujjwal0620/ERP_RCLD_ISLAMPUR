"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import { formatBatchOptionLabel } from "@/lib/academics/batch-option";
import type { IdCardStudent } from "@/lib/id-card-engine";
import IdCardModalButton from "@/components/id-card/IdCardModalButton";
import RegistrationPrintButton from "@/components/students/RegistrationPrintButton";

type BatchOption = {
  id: string;
  batchCode: string;
  name: string;
  courseCode: string;
  courseName: string;
  courseDisplay?: string;
  series?: string[];
  timingSummary?: string;
  facultyDisplay?: string;
  capacity?: number;
  assignedCount?: number;
  remaining: number | null;
  available: boolean;
  status: string;
};

export type StudentDirectoryRow = {
  id: string;
  stCode: string;
  codes: string[];
  cleanName: string;
  course: string;
  batchCode: string;
  batchCodes?: string[];
  formNo: string;
  admissionDate: Date | string | null;
  primaryPhone: string;
  totalFeesPaid: number;
  feePaymentsCount: number;
  dataStatus: string;
  photoUrl: string;
  raw: Record<string, unknown>;
  cardStudent: IdCardStudent | null;
};

export default function StudentsDirectoryTable({
  rows,
}: {
  rows: StudentDirectoryRow[];
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(rows);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setCurrent(rows);
    setSelected((previous) => {
      const visible = new Set(rows.map((row) => row.id));
      return new Set([...previous].filter((id) => visible.has(id)));
    });
  }, [rows]);

  const [batchLoadError, setBatchLoadError] = useState("");
  async function loadBatches() {
    try {
      const res = await fetch("/api/students/bulk-assign-batch", { cache: "no-store" });
      const data = await res.json().catch(() => ({})) as { items?: BatchOption[]; error?: string };
      if (res.ok && Array.isArray(data.items)) {
        setBatches(data.items);
        setBatchLoadError("");
      } else {
        setBatchLoadError(data.error || `Could not load batches (HTTP ${res.status})`);
      }
    } catch (e) {
      setBatchLoadError(e instanceof Error ? e.message : "Could not load batches");
    }
  }

  // Load batch options once on mount. Also refresh when a selection appears (so the list is fresh)
  // but avoid double-fetch on initial mount when selection is empty.
  const didMount = useRef(false);
  useEffect(() => { void loadBatches(); }, []);
  useEffect(() => {
    if (!didMount.current) { didMount.current = true; return; }
    if (selected.size > 0) void loadBatches();
  }, [selected.size]);

  const allSelected = useMemo(
    () => current.length > 0 && current.every((row) => selected.has(row.id)),
    [current, selected],
  );

  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(current.map((row) => row.id)));
  }

  async function deleteSelected() {
    const ids = [...selected];
    if (!ids.length) return;
    if (
      !window.confirm(
        `Permanently delete ${ids.length} student record${ids.length === 1 ? "" : "s"}? This also removes their registration identifiers and fee records.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/students/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!response.ok || !data.ok)
        throw new Error(data.error || "DELETE_FAILED");
      setCurrent((rowsNow) => rowsNow.filter((row) => !selected.has(row.id)));
      setSelected(new Set());
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "DELETE_FAILED");
    } finally {
      setBusy(false);
    }
  }

  const selectedRows = useMemo(() => current.filter((r) => selected.has(r.id)), [current, selected]);
  const selectedCourses = useMemo(() => [...new Set(selectedRows.map((r) => String(r.course || "").trim().toUpperCase()).filter(Boolean))], [selectedRows]);
  // Multi-batch rule: selected students keep their other batches. Sending them
  // to a batch ADDS it, and students already in the exact target batch are skipped.
  const canAssign = selected.size > 0;
  const compatibleBatches = useMemo(() => {
    const course = selectedCourses[0] || "";
    // Show all active/planned batches (including full ones) so the user can see
    // the batch they created. Same-course batches are listed first.
    const scored = batches.map((b) => {
      const bCode = String(b.courseCode || "").trim().toUpperCase();
      const bName = String(b.courseName || "").trim().toUpperCase();
      const match = !course || !bCode || bCode === course || bName === course;
      return { b, match };
    });
    scored.sort((a, b2) => (Number(b2.match) - Number(a.match)) || (Number(b2.b.available) - Number(a.b.available)));
    return scored.map((x) => ({ ...x.b, __courseMatch: x.match } as BatchOption & { __courseMatch: boolean }));
  }, [batches, selectedCourses]);
  const selectedBatch = useMemo(
    () => compatibleBatches.find((b) => b.id === selectedBatchId) || null,
    [compatibleBatches, selectedBatchId],
  );
  const batchCodesOfRow = (row: StudentDirectoryRow): string[] => {
    const list = Array.isArray(row.batchCodes) ? row.batchCodes.filter(Boolean) : [];
    if (list.length) return list;
    return row.batchCode ? [row.batchCode] : [];
  };

  async function assignSelected() {
    if (!selectedBatchId || selected.size === 0) return;
    setAssignBusy(true); setError(""); setNotice("");
    try {
      const target = compatibleBatches.find((b) => b.id === selectedBatchId);
      const targetLabel = target ? (target.batchCode || target.name || "batch") : "batch";
      const response = await fetch("/api/students/bulk-assign-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: selectedBatchId, studentIds: [...selected] }),
      });
      const data = await response.json().catch(() => ({})) as {
        ok?: boolean;
        error?: string;
        code?: string;
        assigned?: number;
        skipped?: number;
        batchCode?: string;
        batchName?: string;
        note?: string;
        conflicts?: Array<{ stCode?: string; currentBatchCode?: string }>;
      };
      if (!response.ok || !data.ok) {
        if (data.code === "ALREADY_ASSIGNED" && Array.isArray(data.conflicts) && data.conflicts.length) {
          const first = data.conflicts[0];
          const current = first.currentBatchCode || "another batch";
          throw new Error(
            `Already assigned to ${current}. Use Shift Batch to move the student instead of adding them to a second batch.`,
          );
        }
        throw new Error(data.error || "ASSIGN_FAILED");
      }
      setNotice(data.note
        ? `${data.assigned || 0} student(s) added to ${data.batchCode || data.batchName || targetLabel}; ${data.skipped || 0} already there.`
        : `${data.assigned || 0} student(s) assigned to ${data.batchCode || data.batchName || targetLabel}.`);
      setSelected(new Set());
      setSelectedBatchId("");
      router.refresh();
      // refresh batches
      const res = await fetch("/api/students/bulk-assign-batch", { cache: "no-store" });
      const b = await res.json().catch(() => ({})) as { items?: BatchOption[] };
      if (res.ok && Array.isArray(b.items)) setBatches(b.items);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "ASSIGN_FAILED");
    } finally {
      setAssignBusy(false);
    }
  }

  return (
    <div className="student-directory-full">
      {error && <p className="form-error">{error}</p>}
      {notice && <p className="toast-message">{notice}</p>}
      {batchLoadError && <p className="form-error">Batch list: {batchLoadError}</p>}
      <div className="student-bulk-bar">
        <span>
          {selected.size
            ? `${selected.size} selected`
            : "Select rows to delete or assign students to a batch"}
        </span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="secondary-action danger-action"
            disabled={busy || selected.size === 0}
            onClick={() => void deleteSelected()}
          >
            {busy
              ? "Deleting…"
              : `Delete selected${selected.size ? ` (${selected.size})` : ""}`}
          </button>
        </div>
      </div>
      {selected.size > 0 && (
        <div className="erp-card" style={{ marginBottom: 12 }}>
          <div className="erp-card-head" style={{ alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h3 style={{ margin: 0 }}>Assign selected students to batch</h3>
              <p style={{ margin: "4px 0 0" }}>
                Students from any course can be added to any batch. Adding a batch keeps every other batch the student already has; students already in the target batch are skipped. If a batch is missing, click Refresh batches.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <select className="filter-select" value={selectedBatchId} onChange={(e) => setSelectedBatchId(e.target.value)} disabled={!canAssign || assignBusy}>
                <option value="">Select available batch ({compatibleBatches.length})</option>
                {compatibleBatches.map((b) => {
                  const match = (b as BatchOption & { __courseMatch?: boolean }).__courseMatch !== false;
                  return (
                  <option key={b.id} value={b.id}>
                    {formatBatchOptionLabel(b, { otherCourse: !match })}
                  </option>
                  );
                })}
              </select>
              <button type="button" className="secondary-action" onClick={() => void loadBatches()} disabled={assignBusy}>Refresh batches</button>
              <button type="button" className="primary-action" disabled={!canAssign || !selectedBatchId || assignBusy} onClick={() => void assignSelected()}>
                {assignBusy ? "Assigning..." : "Send to Batch"}
              </button>
            </div>
          </div>
          {selectedRows.length > 0 && (
            <div style={{ margin: "10px 0 0", display: "grid", gap: 4 }}>
              <span className="batch-detail-label">Selected students — current batches</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {selectedRows.slice(0, 30).map((row) => {
                  const codes = batchCodesOfRow(row);
                  return (
                    <span key={row.id} className="code-badge" title={codes.length ? codes.join(", ") : "No batch yet"}>
                      {row.cleanName.split(" ")[0] || row.stCode || "Student"}: {codes.length === 0 ? "0" : codes.length === 1 ? codes[0] : `${codes.length} Batches · ${codes.join(", ")}`}
                    </span>
                  );
                })}
                {selectedRows.length > 30 && <span className="muted-text">+{selectedRows.length - 30} more</span>}
              </div>
            </div>
          )}
          {selectedBatch && (
            <div className="batch-detail-strip">
              <div>
                <span className="batch-detail-label">Batch</span>
                <b>
                  {selectedBatch.batchCode || "Batch"}
                  {selectedBatch.name ? ` · ${selectedBatch.name}` : ""}
                  {selectedBatch.series && selectedBatch.series.length ? ` (${selectedBatch.series.join(", ")})` : ""}
                </b>
              </div>
              <div>
                <span className="batch-detail-label">Course</span>
                <b>{selectedBatch.courseDisplay || selectedBatch.courseCode || selectedBatch.courseName || "No course"}</b>
              </div>
              <div>
                <span className="batch-detail-label">Timing</span>
                <b>{selectedBatch.timingSummary || "Timing not set"}</b>
              </div>
              <div>
                <span className="batch-detail-label">Faculty</span>
                <b>{selectedBatch.facultyDisplay || "Unassigned"}</b>
              </div>
              <div>
                <span className="batch-detail-label">Seats</span>
                <b>
                  {typeof selectedBatch.assignedCount === "number" ? `${selectedBatch.assignedCount} enrolled · ` : ""}
                  {selectedBatch.remaining === null || selectedBatch.remaining === undefined ? "No seat limit" : `${selectedBatch.remaining} seats left`}
                </b>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="student-table-wrap">
        <table className="student-table">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Select all students on this page"
                  checked={allSelected}
                  onChange={toggleAll}
                />
              </th>
              <th>Photo</th>
              <th>Student</th>
              <th>Course</th>
              <th>Batch</th>
              <th>D_O_A</th>
              <th>Phone</th>
              <th>Total fees paid</th>
              <th>Data status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {current.map((student, index) => (
              <tr
                key={student.stCode || student.id || `student-row-${index}`}
                className={selected.has(student.id) ? "selected-row" : undefined}
              >
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${student.cleanName}`}
                    checked={selected.has(student.id)}
                    onChange={() => toggle(student.id)}
                  />
                </td>
                <td>
                  {student.photoUrl ? (
                    <img
                      src={student.photoUrl}
                      alt=""
                      width="36"
                      height="36"
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span className="student-cell-placeholder">
                      {student.cleanName.slice(0, 1).toUpperCase() || "?"}
                    </span>
                  )}
                </td>
                <td>
                  <b>{student.cleanName}</b>
                  <small>
                    <span className="code-badge">
                      {student.stCode || student.codes[0] || "—"}
                    </span>
                    {student.formNo ? ` · Form ${student.formNo}` : ""}
                  </small>
                </td>
                <td>
                  <span className="course-pill">
                    {student.course || "—"}
                  </span>
                </td>
                <td>
                  {(() => {
                    const codes = batchCodesOfRow(student);
                    if (!codes.length) return <span className="muted-text">Unassigned</span>;
                    if (codes.length === 1) return <span className="code-badge">{codes[0]}</span>;
                    return (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }} title={codes.join(", ")}>
                        <span className="status-pill warn">{codes.length} Batches</span>
                        <span className="code-badge">{codes.join(", ")}</span>
                      </div>
                    );
                  })()}
                </td>
                <td className="tabular-nums">
                  {formatDate(student.admissionDate as Date | null)}
                </td>
                <td className="tabular-nums">
                  {student.primaryPhone || "—"}
                </td>
                <td className="tabular-nums">
                  <b>{formatINR(student.totalFeesPaid)}</b>
                  <small>
                    {student.feePaymentsCount} receipt
                    {student.feePaymentsCount === 1 ? "" : "s"}
                  </small>
                </td>
                <td>
                  <span
                    className={`status-pill ${student.dataStatus === "COMPLETE" ? "ok" : "warn"}`}
                  >
                    {student.dataStatus === "COMPLETE"
                      ? "Complete"
                      : "Incomplete"}
                  </span>
                </td>
                <td>
                  <div className="id-row-action">
                    <Link
                      href={
                        "/dashboard/students/" +
                        (student.stCode || student.codes[0] || student.id)
                      }
                      className="table-link"
                    >
                      Profile
                    </Link>
                    <RegistrationPrintButton
                      student={student.raw || {}}
                      identifierCode={student.codes[0] || ""}
                      photoUrl={student.photoUrl}
                      label="Print Form"
                      className="table-link"
                    />
                    {student.cardStudent && (
                      <IdCardModalButton
                        student={student.cardStudent}
                        label="ID Card"
                        className="table-link"
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
