"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import type { IdCardStudent } from "@/lib/id-card-engine";
import IdCardModalButton from "@/components/id-card/IdCardModalButton";
import RegistrationPrintButton from "@/components/students/RegistrationPrintButton";

type BatchOption = { id: string; batchCode: string; name: string; courseCode: string; courseName: string; remaining: number | null; available: boolean; status: string };

export type StudentDirectoryRow = {
  id: string;
  stCode: string;
  codes: string[];
  cleanName: string;
  course: string;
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

  useEffect(() => { void loadBatches(); }, []);
  useEffect(() => { if (selected.size > 0) void loadBatches(); }, [selected.size]);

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
  // Multi-batch: allow assigning students who are already in other batches.
  // Backend rejects if any selected student is already in the chosen target batch.
  const canAssign = selected.size > 0;
  const compatibleBatches = useMemo(() => {
    const course = selectedCourses[0] || "";
    // Show all active/planned batches (including full ones) so user can see the batch they created.
    const scored = batches.map((b) => {
      const bCode = String(b.courseCode || "").trim().toUpperCase();
      const bName = String(b.courseName || "").trim().toUpperCase();
      const match = !course || !bCode || bCode === course || bName === course;
      return { b, match };
    });
    scored.sort((a, b2) => (Number(b2.match) - Number(a.match)) || (Number(b2.b.available) - Number(a.b.available)));
    return scored.map((x) => ({ ...x.b, __courseMatch: x.match } as BatchOption & { __courseMatch: boolean }));
  }, [batches, selectedCourses]);

  async function assignSelected() {
    if (!selectedBatchId || selected.size === 0) return;
    setAssignBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/students/bulk-assign-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: selectedBatchId, studentIds: [...selected] }),
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; assigned?: number; batchName?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || "ASSIGN_FAILED");
      setNotice(`${data.assigned || 0} student(s) assigned to ${data.batchName || "batch"}.`);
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
                Students from any course can be assigned to any batch. All active/planned batches are shown. If a batch is missing, click Refresh batches.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <select className="filter-select" value={selectedBatchId} onChange={(e) => setSelectedBatchId(e.target.value)} disabled={!canAssign || assignBusy}>
                <option value="">Select available batch ({compatibleBatches.length})</option>
                {compatibleBatches.map((b) => {
                  const match = (b as BatchOption & { __courseMatch?: boolean }).__courseMatch !== false;
                  return (
                  <option key={b.id} value={b.id}>
                    {match ? "" : "[Different course] "}{b.batchCode} — {b.courseCode || "No course"} ({b.name}){b.remaining === null ? "" : ` · ${b.remaining} seats left`}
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
