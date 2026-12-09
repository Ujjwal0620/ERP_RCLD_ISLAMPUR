"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate } from "@/lib/format";
import DropoutActions from "@/components/students/DropoutActions";

export type DropoutRow = {
  id: string;
  name: string;
  stCode: string;
  mobile: string;
  course: string;
  previousBatchId: string;
  previousBatchCode: string;
  previousBatchName: string;
  previousFaculty: string;
  dropoutRemark: string;
  droppedOn: string | null;
  attendanceTotal: number;
  attendancePresent: number;
  attendancePercentage: number;
  lastCallAt: string | null;
  lastCallingRemark: string;
  callCount: number;
};

type BatchOption = { id: string; label: string };

export default function DropoutRegister({ rows, batches }: { rows: DropoutRow[]; batches: BatchOption[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [course, setCourse] = useState("");
  const [logFor, setLogFor] = useState("");
  const [callRemark, setCallRemark] = useState("");
  const [logging, setLogging] = useState(false);
  const [error, setError] = useState("");

  const courses = useMemo(
    () => [...new Set(rows.map((row) => row.course).filter(Boolean))].sort(),
    [rows],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (course && row.course !== course) return false;
      if (!needle) return true;
      return [
        row.name,
        row.stCode,
        row.mobile,
        row.course,
        row.previousBatchCode,
        row.previousBatchName,
        row.previousFaculty,
        row.dropoutRemark,
      ].join(" ").toLowerCase().includes(needle);
    });
  }, [rows, query, course]);

  async function saveCall(studentId: string) {
    if (callRemark.trim().length < 1) { setError("Write a short calling remark."); return; }
    setLogging(true); setError("");
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(studentId)}/contact-log`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "CALL", callingRemark: callRemark.trim(), remark: callRemark.trim() }),
      });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "CALL_LOG_FAILED");
      setLogFor(""); setCallRemark("");
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "CALL_LOG_FAILED"); }
    finally { setLogging(false); }
  }

  return <div className="erp-card">
    <div className="erp-card-head">
      <div>
        <p className="eyebrow" style={{ margin: 0 }}>Student Lifecycle</p>
        <h2 style={{ margin: "4px 0" }}>Dropout Register</h2>
        <p style={{ margin: 0 }}>Previous batch, faculty, remark and last call are preloaded. Drop Back restores the student to Active; fees, payments and history stay intact.</p>
      </div>
    </div>

    <div className="filter-row">
      <input
        className="search-input"
        placeholder="Search name, form no., mobile, course, batch, faculty or remark"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <select className="filter-select" value={course} onChange={(e) => setCourse(e.target.value)}>
        <option value="">All courses</option>
        {courses.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
      <button type="button" className="secondary-action" onClick={() => { setQuery(""); setCourse(""); }}>Reset</button>
    </div>

    {error && <p className="form-error">{error}</p>}

    <div className="student-table-wrap">
      <table className="student-table">
        <thead>
          <tr>
            <th>Student</th>
            <th>Mobile / Call</th>
            <th>Course</th>
            <th>Previous Batch &amp; Faculty</th>
            <th>Dropout Remark</th>
            <th>Dropped On</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>{filtered.map((row) => <tr key={row.id}>
          <td>
            <b>{row.name}</b>
            <div className="muted" style={{ fontSize: 12 }}>{row.stCode || "—"}</div>
            <Link className="table-link" href={`/dashboard/students/${encodeURIComponent(row.stCode || row.id)}`}>Profile ↗</Link>
          </td>
          <td>
            {row.mobile ? <a href={`tel:${row.mobile}`} style={{ color: "#1d4ed8" }}>{row.mobile}</a> : "—"}
            <div style={{ marginTop: 4 }}>
              <button type="button" className="table-link" onClick={() => { setLogFor(logFor === row.id ? "" : row.id); setCallRemark(""); setError(""); }}>
                Log Call / History {row.callCount > 0 ? `(${row.callCount})` : ""}
              </button>
            </div>
            {row.lastCallAt && <div className="muted" style={{ fontSize: 11 }}>Last call: {formatDate(row.lastCallAt)}</div>}
            {row.lastCallingRemark && <div className="muted" style={{ fontSize: 11 }}>{row.lastCallingRemark}</div>}
            {logFor === row.id && <div style={{ marginTop: 6, minWidth: 220 }}>
              <input
                className="search-input"
                placeholder="Calling remark"
                value={callRemark}
                onChange={(e) => setCallRemark(e.target.value)}
                style={{ width: "100%", marginBottom: 4 }}
              />
              <button type="button" className="secondary-action" disabled={logging} onClick={() => void saveCall(row.id)}>{logging ? "Saving..." : "Save call"}</button>
            </div>}
          </td>
          <td>{row.course || "—"}</td>
          <td>
            <b>{row.previousBatchCode || "—"}</b>
            <div className="muted" style={{ fontSize: 12 }}>{row.previousBatchName || ""}</div>
            <div className="muted" style={{ fontSize: 11 }}>Faculty: {row.previousFaculty || "Unassigned"}</div>
            <div className="muted" style={{ fontSize: 11 }}>Attendance: {row.attendanceTotal} records · {row.attendancePercentage}% present</div>
          </td>
          <td>{row.dropoutRemark || "—"}</td>
          <td className="tabular-nums">{row.droppedOn ? formatDate(row.droppedOn) : "—"}</td>
          <td>
            <DropoutActions
              studentId={row.id}
              studentName={row.name}
              fromBatchId={row.previousBatchId}
              batches={batches}
              previousBatchLabel={[row.previousBatchCode, row.previousBatchName].filter(Boolean).join(" · ")}
              attendanceLabel={`${row.attendanceTotal} records · ${row.attendancePercentage}% present`}
            />
          </td>
        </tr>)}</tbody>
      </table>
    </div>
    {!filtered.length && <p className="empty-copy">No dropped-out students match the current filter.</p>}
  </div>;
}
