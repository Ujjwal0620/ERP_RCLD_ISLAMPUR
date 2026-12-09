"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/format";

type ScheduleSlot = { day?: string; startTime?: string; endTime?: string; series?: string; note?: string };

type Item = {
  id: string;
  action: string;
  fromBatchCode: string;
  fromBatchName: string;
  toBatchCode: string;
  toBatchName: string;
  remark: string;
  effectiveDate?: string;
  createdAt?: string;
  createdByName?: string;
  createdByRole?: string;
  fromFaculty?: string;
  toFaculty?: string;
  fromSeries?: string[];
  toSeries?: string[];
  fromSchedule?: ScheduleSlot[] | null;
  toSchedule?: ScheduleSlot[] | null;
  attendanceSnapshot?: {
    from?: { batchCode?: string; total?: number; present?: number; percentage?: number };
    to?: { batchCode?: string; total?: number; present?: number; percentage?: number };
  } | null;
};

function actionLabel(action: string): string {
  if (action === "TRANSFERRED") return "Batch Shifted";
  if (action === "DROPPED_OUT") return "Dropped Out";
  if (action === "REJOINED") return "Rejoined Batch";
  return action.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function scheduleText(slots: ScheduleSlot[] | null | undefined): string {
  if (!Array.isArray(slots) || !slots.length) return "—";
  return slots
    .filter((slot) => slot.day)
    .map((slot) => `${slot.day}${slot.startTime ? ` ${slot.startTime}${slot.endTime ? `–${slot.endTime}` : ""}` : ""}${slot.series ? ` (${slot.series})` : ""}`)
    .join(", ") || "—";
}

function footprintText(footprint: { total?: number; present?: number; percentage?: number } | undefined): string {
  if (!footprint) return "No attendance records";
  return `${footprint.total ?? 0} records · ${footprint.percentage ?? 0}% present`;
}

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

  return <div className="erp-card" id="movement-footprint">
    <div className="erp-card-head"><div><h3 style={{ margin: 0 }}>Movement Footprint</h3><p style={{ margin: "4px 0 0" }}>Shift, dropout and rejoin cards. Fees, receipts, attendance and earlier history are never rewritten.</p></div></div>
    {loading ? <p className="empty-copy">Loading...</p> : items.length ? <div className="profile-grid two-col">
      {items.map((item) => <article key={item.id} className="profile-panel">
        <div className="profile-panel-title" style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0 }}>{actionLabel(item.action)}</h3>
          <span className={`status-pill ${item.action === "DROPPED_OUT" ? "bad" : item.action === "REJOINED" ? "ok" : "warn"}`} style={{ fontSize: 11 }}>{item.action.replace(/_/g, " ")}</span>
        </div>
        <ul className="profile-list">
          <li><b>{formatDate(item.createdAt || item.effectiveDate)}</b><span>Occurred on</span></li>
          <li><b>{item.fromBatchCode || "—"} → {item.toBatchCode || "—"}</b><span>From → To batch</span></li>
          <li><b>{item.fromFaculty || "—"} → {item.toFaculty || "—"}</b><span>From / To faculty</span></li>
          <li><b>{(item.fromSeries || []).join(", ") || "—"} → {(item.toSeries || []).join(", ") || "—"}</b><span>From / To series</span></li>
          <li><b>{scheduleText(item.fromSchedule)}</b><span>From schedule</span></li>
          {item.toSchedule && <li><b>{scheduleText(item.toSchedule)}</b><span>To schedule</span></li>}
          <li><b>{item.remark || "—"}</b><span>Remark</span></li>
          <li><b>{footprintText(item.attendanceSnapshot?.from)}</b><span>Attendance footprint (previous batch)</span></li>
          <li><b>{item.createdByName || "—"}{item.createdByRole ? ` · ${item.createdByRole}` : ""}</b><span>Recorded by</span></li>
        </ul>
      </article>)}
    </div> : <p className="empty-copy">No movement/dropout history yet.</p>}
  </div>;
}
