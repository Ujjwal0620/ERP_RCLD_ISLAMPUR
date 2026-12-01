"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";

export type OrphanRow = { stCode: string; name: string; course: string; paymentCount: number; total: number; firstPayment: string | null; lastPayment: string | null };
export type StudentAuditRow = { stCode: string; name: string; course: string; admissionDate: string | null; phone: string; missingFields: string[]; dataIssues: string[]; fatherName: string; address: string; qualification: string; formNo: string; gender: string; dob: string | null };
export type ConflictRow = { id: string; stCode: string; rowNumber: number; primaryName: string; conflictingName: string; fileName: string; kind: string };

type AuditProps = {
  initialTab: string;
  orphans: OrphanRow[];
  noFees: StudentAuditRow[];
  incomplete: StudentAuditRow[];
  conflicts: ConflictRow[];
};

type AuditKind = "orphans" | "nofees" | "incomplete" | "conflicts";

const PAGE_SIZE = 20;

const KNOWN_CONFLICTS = [
  "19150 — Sahena Banu / Satyabrata Sikdar",
  "19527 — Md Muzammil Hussain / Dhruv Mandal",
  "20256 — Jiban Roy / Nirnita Das"
];

async function exportExcel(type: AuditKind | "all") {
  const response = await fetch(`/api/dashboard/audit/export?type=${type}`, { cache: "no-store" });
  if (!response.ok) throw new Error("EXPORT_FAILED");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = type === "all" ? "rcld-audit-full-report.xlsx" : `rcld-audit-${type}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}

function AuditPagination({ total, page, onChange }: { total: number; page: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pages);
  return <div className="panel-pagination">
    <span>{total ? `${(current - 1) * PAGE_SIZE + 1}–${Math.min(current * PAGE_SIZE, total)} of ${total}` : "0 rows"} · page {current}/{pages}</span>
    <div><button type="button" className="secondary-action" disabled={current <= 1} onClick={() => onChange(current - 1)}>Previous</button><button type="button" className="secondary-action" disabled={current >= pages} onClick={() => onChange(current + 1)}>Next</button></div>
  </div>;
}

export default function DashboardAuditClient({ orphans, noFees, incomplete, conflicts }: AuditProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [drawer, setDrawer] = useState<{ kind: string; stCode: string; row: StudentAuditRow | ConflictRow | null } | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [pages, setPages] = useState<Record<AuditKind, number>>({ orphans: 1, nofees: 1, incomplete: 1, conflicts: 1 });

  const filtered = useMemo(() => {
    const term = search.toLowerCase();
    const match = (values: unknown[]) => values.some((value) => String(value ?? "").toLowerCase().includes(term));
    return {
      orphans: orphans.filter((row) => match([row.stCode, row.name, row.course])),
      nofees: noFees.filter((row) => match([row.stCode, row.name, row.course, row.phone])),
      incomplete: incomplete.filter((row) => match([row.stCode, row.name, row.missingFields.join(" "), row.dataIssues.join(" ")])),
      conflicts: conflicts.filter((row) => match([row.stCode, row.primaryName, row.conflictingName, row.fileName]))
    };
  }, [search, orphans, noFees, incomplete, conflicts]);

  const pageOf = (kind: AuditKind) => pages[kind] || 1;
  const rowsOf = <T,>(kind: AuditKind, rows: T[]) => {
    const page = Math.min(pageOf(kind), Math.max(1, Math.ceil(rows.length / PAGE_SIZE)));
    return rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  };
  const setPage = (kind: AuditKind, page: number) => setPages((current) => ({ ...current, [kind]: page }));

  async function request(url: string, payload: unknown, success: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      setMessage(data.ok ? success : data.error || "ACTION_FAILED");
      if (data.ok) { setDrawer(null); router.refresh(); }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ACTION_FAILED");
    } finally {
      setBusy(false);
    }
  }

  function openDrawer(kind: string, stCode: string, row: StudentAuditRow | ConflictRow | null) {
    setMessage("");
    setForm(kind === "quickfix" ? {
      fatherName: (row as StudentAuditRow)?.fatherName ?? "", address: (row as StudentAuditRow)?.address ?? "",
      qualification: (row as StudentAuditRow)?.qualification ?? "", formNo: (row as StudentAuditRow)?.formNo ?? "",
      gender: (row as StudentAuditRow)?.gender ?? "", dob: String((row as StudentAuditRow)?.dob ?? "").slice(0, 10),
      phones: (row as StudentAuditRow)?.phone ?? ""
    } : { newStCode: "" });
    setDrawer({ kind, stCode, row });
  }

  return <div className="audit-cards">
    <div className="audit-cards-head"><div><h2>Data Health &amp; Unmapped Audit</h2><p>Separate actionable reconciliation cards with styled Excel exports.</p></div><button type="button" className="secondary-action" onClick={() => void exportExcel("all")}>Export Full Excel Report</button></div>
    <label className="audit-search"><span>Search audit rows</span><input value={search} placeholder="St_Code, name, course or issue" onChange={event => { setSearch(event.target.value); setPages({ orphans: 1, nofees: 1, incomplete: 1, conflicts: 1 }); }} /></label>
    {message && <p className={message.includes("failed") || message.includes("FAILED") || message.includes("EXISTS") || message.includes("IN_USE") ? "form-error" : "toast-message"}>{message}</p>}

    <article className="erp-card audit-card">
      <div className="erp-card-head"><div><h3>Unmapped Fees</h3><p>{filtered.orphans.length} groups from the fee sheet without a mapped profile.</p></div><button type="button" className="secondary-action" onClick={() => void exportExcel("orphans")}>Export to Excel</button></div>
      <div className="panel-scroll"><table className="student-table compact-table"><thead><tr><th>St_Code</th><th>Name from fee sheet</th><th>Course</th><th>Receipts</th><th>Total paid</th><th>Action</th></tr></thead><tbody>{rowsOf("orphans", filtered.orphans).map((row) => <tr key={row.stCode}>
        <td className="tabular-nums"><span className="code-badge">{row.stCode}</span></td><td>{row.name || "—"}</td><td>{row.course || "—"}</td><td className="tabular-nums">{row.paymentCount}</td><td className="tabular-nums">{formatINR(row.total)}</td>
        <td><button type="button" className="table-link" onClick={() => request("/api/admin/audit/create-student", { stCode: row.stCode, name: row.name, course: row.course }, `Profile created and ${row.paymentCount} fee(s) linked`)}>Create Student Profile</button></td>
      </tr>)}</tbody></table>{!filtered.orphans.length && <p className="empty-copy">No orphan fee records.</p>}</div>
      <AuditPagination total={filtered.orphans.length} page={pageOf("orphans")} onChange={(page) => setPage("orphans", page)} />
    </article>

    <article className="erp-card audit-card">
      <div className="erp-card-head"><div><h3>Students With No Fees</h3><p>{filtered.nofees.length} profiles with no mapped payment.</p></div><button type="button" className="secondary-action" onClick={() => void exportExcel("nofees")}>Export to Excel</button></div>
      <div className="panel-scroll"><table className="student-table compact-table"><thead><tr><th>St_Code</th><th>Name</th><th>Course</th><th>D_O_A</th><th>Phone</th><th>Action</th></tr></thead><tbody>{rowsOf("nofees", filtered.nofees).map((row) => <tr key={row.stCode}>
        <td className="tabular-nums"><span className="code-badge">{row.stCode}</span></td><td>{row.name}</td><td>{row.course || "—"}</td><td className="tabular-nums">{formatDate(row.admissionDate)}</td><td className="tabular-nums">{row.phone || "—"}</td>
        <td><Link className="table-link" href={`/dashboard/students/${encodeURIComponent(row.stCode)}?tab=fees`}>Open Profile / Add Fee</Link></td>
      </tr>)}</tbody></table>{!filtered.nofees.length && <p className="empty-copy">Every student has at least one mapped payment.</p>}</div>
      <AuditPagination total={filtered.nofees.length} page={pageOf("nofees")} onChange={(page) => setPage("nofees", page)} />
    </article>

    {/* <article className="erp-card audit-card">
      <div className="erp-card-head"><div><h3>Insufficient Student Data</h3><p>{filtered.incomplete.length} profiles with missing or invalid fields.</p></div><button type="button" className="secondary-action" onClick={() => void exportExcel("incomplete")}>Export to Excel</button></div>
      <div className="panel-scroll"><table className="student-table compact-table"><thead><tr><th>St_Code</th><th>Name</th><th>Missing / invalid fields</th><th>D_O_A</th><th>Action</th></tr></thead><tbody>{rowsOf("incomplete", filtered.incomplete).map((row) => <tr key={row.stCode}>
        <td className="tabular-nums"><span className="code-badge">{row.stCode}</span></td><td>{row.name}</td>
        <td>{row.missingFields.map((field: string) => <span key={field} className="status-pill warn">{field}</span>)}{row.dataIssues.map((issue: string) => <span key={issue} className="status-pill bad">{issue}</span>)}</td>
        <td className="tabular-nums">{formatDate(row.admissionDate)}</td>
        <td><button type="button" className="table-link" onClick={() => openDrawer("quickfix", row.stCode, row)}>Quick Edit</button></td>
      </tr>)}</tbody></table>{!filtered.incomplete.length && <p className="empty-copy">No incomplete profiles.</p>}</div>
      <AuditPagination total={filtered.incomplete.length} page={pageOf("incomplete")} onChange={(page) => setPage("incomplete", page)} />
    </article> */}

    <article className="erp-card audit-card">
      <div className="erp-card-head"><div><h3>Duplicate St_Code Conflicts</h3><p>{filtered.conflicts.length} source conflicts awaiting correction.</p></div><button type="button" className="secondary-action" onClick={() => void exportExcel("conflicts")}>Export to Excel</button></div>
      <div className="notice-panel known-conflicts"><b>Known source-data issue in Admission List 01.04.2025 to 17.11.2026</b><p>Three pairs of different students accidentally share a registration number. Assign distinct codes to keep all 3,225 real individuals separated cleanly:</p><ul>{KNOWN_CONFLICTS.map((item) => <li key={item}>{item}</li>)}</ul></div>
      <div className="panel-scroll"><table className="student-table compact-table"><thead><tr><th>St_Code</th><th>Student A</th><th>Student B</th><th>Source row</th><th>File</th><th>Action</th></tr></thead><tbody>{rowsOf("conflicts", filtered.conflicts).map((row) => <tr key={row.id}>
        <td className="tabular-nums"><span className="code-badge">{row.stCode}</span></td><td>{row.primaryName || "—"}</td><td>{row.conflictingName || "—"}</td><td className="tabular-nums">{row.rowNumber || "—"}</td><td>{row.fileName || "—"}</td>
        <td><button type="button" className="table-link" onClick={() => openDrawer("conflict", row.stCode, row)}>Assign corrected St_Code</button></td>
      </tr>)}</tbody></table>{!filtered.conflicts.length && <p className="empty-copy">No open duplicate conflicts detected.</p>}</div>
      <AuditPagination total={filtered.conflicts.length} page={pageOf("conflicts")} onChange={(page) => setPage("conflicts", page)} />
    </article>

    {drawer && <div className="id-modal-backdrop"><div className="id-modal audit-drawer"><div className="erp-card-head"><h3>{drawer.kind === "quickfix" ? `Quick edit ${drawer.stCode}` : `Resolve ${drawer.stCode}`}</h3><button type="button" className="id-modal-close" onClick={() => setDrawer(null)}>×</button></div>
      {drawer.kind === "quickfix" ? <div className="student-form-grid">
        {["fatherName", "address", "qualification", "formNo", "gender", "phones", "dob"].map((field) => <label key={field} className="student-filter-field"><span>{field}</span><input value={form[field] ?? ""} type={field === "dob" ? "date" : "text"} onChange={(event) => setForm({ ...form, [field]: event.target.value })} /></label>)}
      </div> : <label className="student-filter-field"><span>New distinct St_Code</span><input value={form.newStCode ?? ""} placeholder="e.g. 19150A" onChange={(event) => setForm({ ...form, newStCode: event.target.value })} /></label>}
      <div className="form-actions">{drawer.kind === "quickfix"
        ? <button type="button" className="primary-action" disabled={busy} onClick={() => request(`/api/admin/students/${encodeURIComponent(drawer.stCode)}/quick-fix`, form, "Profile updated")}>Save changes</button>
        : <button type="button" className="primary-action" disabled={busy} onClick={() => request("/api/admin/audit/assign-code", { conflictId: (drawer.row as ConflictRow)?.id, newStCode: form.newStCode }, "Conflict resolved")}>Assign code</button>}
        <button type="button" className="secondary-action" onClick={() => setDrawer(null)}>Cancel</button></div>
    </div></div>}
  </div>;
}
