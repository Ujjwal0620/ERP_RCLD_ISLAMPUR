"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatDate, formatINR } from "@/lib/format";

export type RecentAdmissionRow = {
  id: string;
  stCode: string;
  name: string;
  course: string;
  admissionDate: string | null;
  totalFee: number;
  feesPaid: number;
  dueAmount: number;
  feeStatus: "Paid" | "Partial" | "Due";
};

const statusClass = (status: RecentAdmissionRow["feeStatus"]) =>
  status === "Paid" ? "ok" : status === "Partial" ? "warn" : "bad";

export default function RecentAdmissionsCard({ rows }: { rows: RecentAdmissionRow[] }) {
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages);
  const visible = useMemo(() => rows.slice((current - 1) * pageSize, current * pageSize), [rows, current]);

  return <section className="erp-card dashboard-panel recent-admissions-card">
    <div className="erp-card-head"><div><h2>Recent Admissions</h2><p>Latest {total} admissions · sorted by admission date · 10 per page</p></div><span className="status-pill ok">Live</span></div>
    <div className="panel-scroll"><table className="student-table compact-table recent-admissions-table"><thead><tr><th>Registration No.</th><th>Student</th><th>Course</th><th>D_O_A</th><th>Total Fee</th><th>Paid</th><th>Due</th><th>Status</th><th>Action</th></tr></thead><tbody>{visible.map((student) => <tr key={student.id}>
      <td className="tabular-nums"><span className="code-badge">{student.stCode || "—"}</span></td>
      <td>{student.name || "—"}</td>
      <td>{student.course || "—"}</td>
      <td className="tabular-nums">{formatDate(student.admissionDate)}</td>
      <td className="tabular-nums">{formatINR(student.totalFee)}</td>
      <td className="tabular-nums">{formatINR(student.feesPaid)}</td>
      <td className="tabular-nums">{formatINR(student.dueAmount)}</td>
      <td><span className={`status-pill ${statusClass(student.feeStatus)}`}>{student.feeStatus}</span></td>
      <td><Link className="table-link" href={`/dashboard/students/${encodeURIComponent(student.stCode || student.id)}`}>Profile</Link></td>
    </tr>)}</tbody></table>{!visible.length && <p className="empty-copy">No admissions yet.</p>}</div>
    <div className="panel-pagination"><span>Page {current} of {pages}</span><div><button type="button" className="secondary-action" disabled={current <= 1} onClick={() => setPage(current - 1)}>Previous</button><button type="button" className="secondary-action" disabled={current >= pages} onClick={() => setPage(current + 1)}>Next</button></div></div>
  </section>;
}
