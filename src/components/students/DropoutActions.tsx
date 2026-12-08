"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type BatchOption = { id: string; label: string };
export default function DropoutActions({ studentId, studentName, fromBatchId, batches }: { studentId: string; studentName: string; fromBatchId: string; batches: BatchOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [toBatchId, setToBatchId] = useState(fromBatchId || "");
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function rejoin() {
    if (!toBatchId) { setError("Select a batch."); return; }
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(studentId)}/movement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REJOINED", fromBatchId: fromBatchId || undefined, toBatchId, remark }),
      });
      const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "REJOIN_FAILED");
      setOpen(false);
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "REJOIN_FAILED"); }
    finally { setBusy(false); }
  }

  return <div>
    <button type="button" className="table-link" onClick={() => setOpen((v) => !v)}>{open ? "Close" : "Dropback / Rejoin"}</button>
    {open && <div style={{ marginTop: 8, padding: 8, border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", minWidth: 280 }}>
      <div style={{ fontSize: 12, marginBottom: 6 }}><b>Rejoin {studentName}</b> (same or another batch). Fees/records stay intact.</div>
      <select className="filter-select" value={toBatchId} onChange={(e) => setToBatchId(e.target.value)} style={{ width: "100%", marginBottom: 6 }}>
        <option value="">Select batch</option>
        {batches.map((b) => <option key={b.id} value={b.id}>{b.label}{b.id === fromBatchId ? " (same batch)" : ""}</option>)}
      </select>
      <input className="search-input" placeholder="Remark (optional)" value={remark} onChange={(e) => setRemark(e.target.value)} style={{ width: "100%", marginBottom: 6 }} />
      {error && <div className="form-error" style={{ marginBottom: 6 }}>{error}</div>}
      <button type="button" className="primary-action" disabled={busy} onClick={() => void rejoin()}>{busy ? "Saving..." : "Rejoin to batch"}</button>
    </div>}
  </div>;
}
