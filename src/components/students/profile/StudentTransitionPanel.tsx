"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatBatchOptionLabel } from "@/lib/academics/batch-option";

type BatchOption = {
  id: string;
  batchCode: string;
  name: string;
  courseCode?: string;
  courseName?: string;
  series?: string[];
  timingSummary?: string;
  facultyDisplay?: string;
  capacity?: number;
  assignedCount?: number;
  remaining?: number | null;
};

type MovementItem = {
  action: string;
  fromBatchId?: string;
  fromBatchCode?: string;
  toBatchCode?: string;
  attendanceSnapshot?: { from?: { total?: number; present?: number; percentage?: number } } | null;
};

type Mode = "shift" | "dropout" | "rejoin" | "";

/**
 * Shift Batch / Mark Dropout / Drop Back to Batch actions on the student
 * profile. These call the same movement API as the Batch Sheet; the server
 * enforces auth, seats and mandatory remarks.
 */
export default function StudentTransitionPanel({
  studentId,
  studentName,
  status,
  currentBatchId,
  currentBatchCode,
  currentBatchCodes,
}: {
  studentId: string;
  studentName: string;
  status: string;
  currentBatchId: string;
  currentBatchCode: string;
  currentBatchCodes?: string[];
}) {
  const router = useRouter();
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [lastDropBatchId, setLastDropBatchId] = useState("");
  const [lastDropBatchLabel, setLastDropBatchLabel] = useState("");
  const [attendanceLabel, setAttendanceLabel] = useState("");
  const [mode, setMode] = useState<Mode>("");
  const [targetId, setTargetId] = useState("");
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const dropped = status === "DROPPED_OUT";

  useEffect(() => {
    void (async () => {
      try {
        const [batchRes, movementRes] = await Promise.all([
          fetch("/api/students/bulk-assign-batch", { cache: "no-store" }),
          fetch(`/api/students/${encodeURIComponent(studentId)}/movement`, { cache: "no-store" }),
        ]);
        const batchJson = await batchRes.json().catch(() => ({})) as { items?: BatchOption[] };
        if (batchRes.ok && Array.isArray(batchJson.items)) setBatches(batchJson.items);
        const movementJson = await movementRes.json().catch(() => ({})) as { items?: MovementItem[] };
        const lastDrop = (movementJson.items || []).find((item) => item.action === "DROPPED_OUT");
        if (lastDrop) {
          const snapshot = lastDrop.attendanceSnapshot?.from;
          setLastDropBatchId(String(lastDrop.fromBatchId || ""));
          setLastDropBatchLabel(String(lastDrop.fromBatchCode || ""));
          setAttendanceLabel(snapshot ? `${snapshot.total ?? 0} records · ${snapshot.percentage ?? 0}% present` : "");
        }
      } catch { /* leave the panel usable; actions stay disabled without batches */ }
    })();
  }, [studentId]);

  const selectable = useMemo(
    () => batches.filter((batch) => (mode === "shift" ? batch.id !== currentBatchId : true)).filter((batch) => batch.remaining === null || batch.remaining === undefined || batch.remaining > 0),
    [batches, mode, currentBatchId],
  );

  function open(next: Mode) {
    setMode(next); setError(""); setMessage(""); setRemark("");
    setTargetId(next === "rejoin" ? lastDropBatchId : "");
  }

  async function submit(action: "TRANSFERRED" | "DROPPED_OUT" | "REJOINED") {
    if (remark.trim().length < 3) { setError("Enter a remark of at least 3 characters."); return; }
    if (action !== "DROPPED_OUT" && !targetId) { setError("Select a batch."); return; }
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(studentId)}/movement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(action === "TRANSFERRED" ? { fromBatchId: currentBatchId || undefined } : {}),
          ...(targetId ? { toBatchId: targetId } : {}),
          remark: remark.trim(),
        }),
      });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "MOVEMENT_FAILED");
      setMessage(action === "TRANSFERRED" ? "Batch shifted." : action === "DROPPED_OUT" ? "Student marked as dropped out." : "Student rejoined the batch.");
      setMode(""); setRemark(""); setTargetId("");
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "MOVEMENT_FAILED"); }
    finally { setBusy(false); }
  }

  return <div className="erp-card">
    <div className="erp-card-head">
      <div>
        <h3 style={{ margin: 0 }}>Batch Movement</h3>
        <p style={{ margin: "4px 0 0" }}>Shift a student to another batch, mark a dropout, or drop a dropped-out student back into a batch. Fees, payments and history are preserved.</p>
      </div>
    </div>

    <div className="profile-status-row" style={{ marginBottom: 10, flexWrap: "wrap" }}>
      <span className={`status-pill ${dropped ? "bad" : "ok"}`}>
        {dropped
          ? "Dropped Out"
          : (currentBatchCodes && currentBatchCodes.length ? currentBatchCodes : currentBatchCode ? [currentBatchCode] : []).length
            ? `${(currentBatchCodes && currentBatchCodes.length ? currentBatchCodes : [currentBatchCode]).length} Batch${(currentBatchCodes && currentBatchCodes.length ? currentBatchCodes : [currentBatchCode]).length === 1 ? "" : "es"}: ${(currentBatchCodes && currentBatchCodes.length ? currentBatchCodes : [currentBatchCode]).join(", ")}`
            : "Unassigned"}
      </span>
      {!dropped && <button type="button" className="secondary-action" onClick={() => open("shift")}>Shift Batch</button>}
      {!dropped && <button type="button" className="secondary-action danger-action" onClick={() => open("dropout")}>Mark Dropout</button>}
      {dropped && <button type="button" className="primary-action" onClick={() => open("rejoin")}>Drop Back to Batch</button>}
    </div>

    {message && <p className="toast-message">{message}</p>}

    {mode && <div style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: 12 }}>
      <h4 style={{ marginTop: 0 }}>
        {mode === "shift" ? `Shift ${studentName}` : mode === "dropout" ? `Mark ${studentName} as dropout` : `Drop Back ${studentName} to a batch`}
      </h4>
      {mode === "rejoin" && <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        <div><b>Restore Previous Academic Footprint</b></div>
        <div>Previous batch: {lastDropBatchLabel || "—"}</div>
        <div>Attendance: {attendanceLabel || "No attendance recorded"}</div>
      </div>}
      {mode !== "dropout" && <label>Batch
        <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
          <option value="">Select batch</option>
          {selectable.map((batch) => <option key={batch.id} value={batch.id}>{formatBatchOptionLabel(batch)}{batch.id === lastDropBatchId ? " (previous batch)" : ""}</option>)}
        </select>
      </label>}
      <label>Remark (required, min 3 characters)<textarea rows={2} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder={mode === "dropout" ? "Why is the student dropping out?" : mode === "rejoin" ? "Resumption note" : "Reason for shifting"} /></label>
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary-action" onClick={() => setMode("")}>Cancel</button>
        <button
          type="button"
          className="primary-action"
          disabled={busy || remark.trim().length < 3 || (mode !== "dropout" && !targetId)}
          onClick={() => void submit(mode === "shift" ? "TRANSFERRED" : mode === "dropout" ? "DROPPED_OUT" : "REJOINED")}
        >
          {busy ? "Saving..." : mode === "dropout" ? "Confirm Dropout" : mode === "rejoin" ? "Confirm Drop Back" : "Confirm Shift"}
        </button>
      </div>
    </div>}
  </div>;
}
