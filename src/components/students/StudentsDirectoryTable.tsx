"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import type { IdCardStudent } from "@/lib/id-card-engine";
import IdCardModalButton from "@/components/id-card/IdCardModalButton";
import RegistrationPrintButton from "@/components/students/RegistrationPrintButton";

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

  useEffect(() => {
    setCurrent(rows);
    setSelected((previous) => {
      const visible = new Set(rows.map((row) => row.id));
      return new Set([...previous].filter((id) => visible.has(id)));
    });
  }, [rows]);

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

  return (
    <div className="student-directory-full">
      {error && <p className="form-error">{error}</p>}
      <div className="student-bulk-bar">
        <span>
          {selected.size
            ? `${selected.size} selected`
            : "Select rows to delete multiple students"}
        </span>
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
