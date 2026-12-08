"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/format";

type Item = { id: string; type: string; remark: string; callingRemark: string; createdAt?: string; createdByName?: string };

export default function StudentContactHistory({ studentId }: { studentId: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`/api/students/${encodeURIComponent(studentId)}/contact-log`, { cache: "no-store" });
        const json = await res.json().catch(() => ({})) as { items?: Item[] };
        if (res.ok && Array.isArray(json.items)) setItems(json.items);
      } finally { setLoading(false); }
    })();
  }, [studentId]);

  return <div className="erp-card">
    <div className="erp-card-head"><div><h3 style={{ margin: 0 }}>Calling / Contact Remarks</h3><p style={{ margin: "4px 0 0" }}>Saved from batch sheet/calling actions.</p></div></div>
    {loading ? <p className="empty-copy">Loading...</p> : items.length ? <div className="student-table-wrap"><table className="student-table">
      <thead><tr><th>When</th><th>Type</th><th>Remark</th><th>By</th></tr></thead>
      <tbody>{items.map((i) => <tr key={i.id}><td>{i.createdAt ? formatDate(i.createdAt) : "—"}</td><td>{i.type}</td><td>{i.callingRemark || i.remark || "—"}</td><td>{i.createdByName || "—"}</td></tr>)}</tbody>
    </table></div> : <p className="empty-copy">No call/contact remarks yet.</p>}
  </div>;
}
