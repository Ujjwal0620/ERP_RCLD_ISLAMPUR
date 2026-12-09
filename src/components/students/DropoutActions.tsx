"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type BatchOption = { id: string; label: string };

/**
 * Drop Back to Batch panel. The target batch is pre-selected to the previous
 * batch when it is still open; the remark is mandatory. Rejoining only restores
 * batch membership + ACTIVE status — fees, payments, attendance and history are
 * untouched.
 */
export default function DropoutActions({
  studentId,
  studentName,
  fromBatchId,
  batches,
  previousBatchLabel,
  attendanceLabel,
}: {
  studentId: string;
  studentName: string;
  fromBatchId: string;
  batches: BatchOption[];
  previousBatchLabel?: string;
  attendanceLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [toBatchId, setToBatchId] = useState(fromBatchId || "");
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function rejoin() {
    if (!toBatchId) { setError("Select a batch."); return; }
    if (remark.trim().length < 3) { setError("Enter a rejoin remark of at least 3 characters."); return; }
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(studentId)}/movement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REJOINED", fromBatchId: fromBatchId || undefined, toBatchId, remark: remark.trim() }),
      });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "REJOIN_FAILED");
      setOpen(false);
      setRemark("");
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "REJOIN_FAILED"); }
    finally { setBusy(false); }
  }

  return <div>
    <button type="button" className="primary-action" onClick={() => setOpen((v) => !v)}>{open ? "Close" : "Drop Back to Batch"}</button>
    {open && <div style={{ marginTop: 8, padding: 10, border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", minWidth: 300, textAlign: "left" }}>
      <div style={{ fontSize: 12, marginBottom: 6 }}><b>Drop Back: {studentName}</b></div>
      <div style={{ fontSize: 11, color: "#475569", marginBottom: 8 }}>
        <div><b>Restore Previous Academic Footprint</b></div>
        <div>Previous batch: {previousBatchLabel || "—"}</div>
        <div>Attendance: {attendanceLabel || "No attendance recorded"}</div>
      </div>
      <select className="filter-select" value={toBatchId} onChange={(e) => setToBatchId(e.target.value)} style={{ width: "100%", marginBottom: 6 }}>
        <option value="">Select batch</option>
        {batches.map((b) => <option key={b.id} value={b.id}>{b.label}{b.id === fromBatchId ? " (previous batch)" : ""}</option>)}
      </select>
      <input className="search-input" placeholder="Rejoin remark (required, min 3 characters)" value={remark} onChange={(e) => setRemark(e.target.value)} style={{ width: "100%", marginBottom: 6 }} />
      {error && <div className="form-error" style={{ marginBottom: 6 }}>{error}</div>}
      <button type="button" className="primary-action" disabled={busy || !toBatchId || remark.trim().length < 3} onClick={() => void rejoin()}>{busy ? "Saving..." : "Confirm Drop Back"}</button>
    </div>}
  </div>;
}
