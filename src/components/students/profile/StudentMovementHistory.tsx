"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/format";

type Item = { id: string; action: string; fromBatchCode: string; fromBatchName: string; toBatchCode: string; toBatchName: string; remark: string; createdAt?: string; createdByName?: string };

export default function StudentMovementHistory({ studentId }: { studentId: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`/api/students/${encodeURIComponent(studentId)}/movement`, { cache: "no-store" });
        const json = await res.json().catch(() => ({})) as { items?: Item[] };
        if (res.ok && Array.isArray(json.items)) setItems(json.items);
      } finally { setLoading(false); }
    })();
  }, [studentId]);

  return <div className="erp-card">
    <div className="erp-card-head"><div><h3 style={{ margin: 0 }}>Batch Movement / Dropout History</h3><p style={{ margin: "4px 0 0" }}>Transfer, dropout, and rejoin actions. Records/fees remain intact.</p></div></div>
    {loading ? <p className="empty-copy">Loading...</p> : items.length ? <div className="student-table-wrap"><table className="student-table">
      <thead><tr><th>When</th><th>Action</th><th>From</th><th>To</th><th>Remark</th><th>By</th></tr></thead>
      <tbody>{items.map((i) => <tr key={i.id}><td>{i.createdAt ? formatDate(i.createdAt) : "—"}</td><td><b>{i.action.replace("_", " ")}</b></td><td>{i.fromBatchCode || i.fromBatchName || "—"}</td><td>{i.toBatchCode || i.toBatchName || "—"}</td><td>{i.remark || "—"}</td><td>{i.createdByName || "—"}</td></tr>)}</tbody>
    </table></div> : <p className="empty-copy">No movement/dropout history yet.</p>}
  </div>;
}
