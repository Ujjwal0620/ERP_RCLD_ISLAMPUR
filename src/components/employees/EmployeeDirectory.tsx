"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Download,
  Eye,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from "lucide-react";
import EmployeeConfigModal from "./EmployeeConfigModal";
import {
  EMPLOYMENT_TYPE_OPTIONS,
  STATUS_OPTIONS,
  type EmployeeConfigData,
} from "./employee-types";

type DirectoryRow = {
  id: string;
  employeeId: string;
  profilePhoto: { url: string };
  fullName: string;
  department: string;
  designation: string;
  primaryMobile: string;
  personalEmail: string;
  employmentType: string;
  status: string;
  dateOfJoining: string | null;
  assignedBatchCount?: number;
  attendanceToday?: string;
  portalLoginStatus?: string;
  portalAccess?: { enabled?: boolean; loginEmail?: string; role?: string };
};

type DirectoryResponse = {
  items?: DirectoryRow[];
  pagination?: { page: number; limit: number; total: number; pages: number };
  summary?: {
    totalActive: number;
    totalProbation: number;
    totalStaff?: number;
    presentToday?: number;
    tasksCompletedToday?: number;
    portalLoginsActive?: number;
    departmentsCount: number;
    monthlyPayrollEstimate: number;
  };
  filters?: { departments?: string[] };
  error?: string;
};

const PAGE_SIZE = 30;

const statusTone: Record<string, string> = {
  Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Probation: "bg-amber-50 text-amber-700 border-amber-200",
  "On Leave": "bg-sky-50 text-sky-700 border-sky-200",
  Resigned: "bg-slate-100 text-slate-600 border-slate-200",
  Terminated: "bg-rose-50 text-rose-700 border-rose-200",
};

const attendanceTone = (value?: string) => {
  if (value === "Present") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (value === "Absent") return "bg-rose-50 text-rose-700 border-rose-200";
  if (value === "Leave" || value === "Half Day") return "bg-amber-50 text-amber-700 border-amber-200";
  if (value === "Holiday") return "bg-sky-50 text-sky-700 border-sky-200";
  return "bg-slate-50 text-slate-500 border-slate-200";
};

const portalTone = (value?: string) => {
  if (value === "Active") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (value === "Suspended") return "bg-rose-50 text-rose-700 border-rose-200";
  return "bg-slate-50 text-slate-500 border-slate-200";
};

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100";
const cardCls = "rounded-2xl border border-slate-200 bg-white shadow-sm";

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "E";
}

export default function EmployeeDirectory() {
  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [summary, setSummary] = useState({
    totalActive: 0,
    totalProbation: 0,
    totalStaff: 0,
    presentToday: 0,
    tasksCompletedToday: 0,
    portalLoginsActive: 0,
    departmentsCount: 0,
    monthlyPayrollEstimate: 0,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    pages: 1,
  });
  const [departments, setDepartments] = useState<string[]>([]);
  const [config, setConfig] = useState<EmployeeConfigData | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [designation, setDesignation] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [status, setStatus] = useState("");
  const [view, setView] = useState<"table" | "cards">("table");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [configOpen, setConfigOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    fetch("/api/employees/config")
      .then((response) => response.json())
      .then((data: { config?: EmployeeConfigData }) => {
        if (data?.config) setConfig(data.config);
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (department) params.set("department", department);
      if (designation) params.set("designation", designation);
      if (employmentType) params.set("employmentType", employmentType);
      if (status) params.set("status", status);
      const response = await fetch(`/api/employees?${params.toString()}`);
      const data = (await response.json().catch(() => ({}))) as DirectoryResponse;
      if (!response.ok) throw new Error(data.error || "Unable to load employees.");
      setRows(Array.isArray(data.items) ? data.items : []);
      if (data.summary) setSummary((prev) => ({ ...prev, ...data.summary }));
      if (data.pagination) setPagination(data.pagination);
      if (Array.isArray(data.filters?.departments)) setDepartments(data.filters.departments);
    } catch (caught) {
      setRows([]);
      setError(caught instanceof Error ? caught.message : "Unable to load employees.");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedQuery, department, designation, employmentType, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const designations = useMemo(
    () => (config?.designations?.length ? config.designations : []),
    [config],
  );
  const departmentOptions = useMemo(
    () => (departments.length ? departments : config?.departments ?? []),
    [departments, config],
  );

  async function softDelete(row: DirectoryRow) {
    const label = row.fullName || row.employeeId;
    if (!window.confirm(`Remove ${label} from the employee directory? The record is soft-deleted and can be restored by an admin.`)) return;
    setBusyId(row.id);
    setError("");
    try {
      const response = await fetch(`/api/employees/${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to remove employee.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to remove employee.");
    } finally {
      setBusyId("");
    }
  }

  async function exportWorkbook() {
    setError("");
    try {
      const response = await fetch("/api/employees/export");
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Unable to export employees.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `employees-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to export employees.");
    }
  }

  function resetFilters() {
    setQuery("");
    setDepartment("");
    setDesignation("");
    setEmploymentType("");
    setStatus("");
    setPage(1);
  }

  const hasFilters = Boolean(debouncedQuery || department || designation || employmentType || status);

  const kpis = [
    { label: "Total Staff", value: (summary.totalStaff || summary.totalActive).toLocaleString("en-IN"), tone: "text-slate-900" },
    { label: "Active Staff", value: summary.totalActive.toLocaleString("en-IN"), tone: "text-emerald-700" },
    { label: "Present Today", value: summary.presentToday.toLocaleString("en-IN"), tone: "text-sky-700" },
    { label: "Tasks Completed Today", value: summary.tasksCompletedToday.toLocaleString("en-IN"), tone: "text-indigo-700" },
    { label: "Portal Logins Active", value: summary.portalLoginsActive.toLocaleString("en-IN"), tone: "text-amber-700" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">People Operations</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Employee Directory</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage employee profiles, departments, roles, batches and portal access.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/dashboard/employees/add"
            className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800"
          >
            <Plus size={16} /> Add Employee
          </Link>
          <Link
            href="/dashboard/employees/import"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Upload size={16} /> Import CSV / Excel
          </Link>
          <button
            type="button"
            onClick={() => void exportWorkbook()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Download size={16} /> Export Excel
          </button>
          <button
            type="button"
            onClick={() => setConfigOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Settings2 size={16} /> Manage Roles / Depts
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {kpis.map((kpi) => (
          <div key={kpi.label} className={`${cardCls} p-4`}>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{kpi.label}</div>
            <div className={`mt-2 text-2xl font-bold tabular-nums ${kpi.tone}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      <div className={`${cardCls} p-4`}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
          <input
            className={inputCls}
            placeholder="Search name, employee ID, mobile or email"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
          <select
            className={inputCls}
            value={department}
            onChange={(event) => {
              setDepartment(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All departments</option>
            {departmentOptions.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select
            className={inputCls}
            value={designation}
            onChange={(event) => {
              setDesignation(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All designations</option>
            {designations.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select
            className={inputCls}
            value={employmentType}
            onChange={(event) => {
              setEmploymentType(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All employment types</option>
            {EMPLOYMENT_TYPE_OPTIONS.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select
            className={inputCls}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {["", "Active", "Probation", "On Leave", "Resigned"].map((item) => (
              <button
                key={item || "all"}
                type="button"
                onClick={() => {
                  setStatus(item);
                  setPage(1);
                }}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  status === item
                    ? "border-sky-700 bg-sky-700 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {item || "All statuses"}
              </button>
            ))}
            {hasFilters ? (
              <button type="button" onClick={resetFilters} className="px-2 py-1 text-xs font-semibold text-sky-700 hover:underline">
                Clear filters
              </button>
            ) : null}
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setView("table")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                view === "table" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              <List size={14} /> Table
            </button>
            <button
              type="button"
              onClick={() => setView("cards")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                view === "cards" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              <LayoutGrid size={14} /> Cards
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      ) : null}

      {view === "table" ? (
        <div className={cardCls}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Role / Department</th>
                  <th className="px-4 py-3">Batches</th>
                  <th className="px-4 py-3">Today Attendance</th>
                  <th className="px-4 py-3">Portal Login</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Joining Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                      Loading employees…
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center">
                      <Users className="mx-auto text-slate-300" size={32} />
                      <p className="mt-2 text-sm font-semibold text-slate-700">
                        {hasFilters ? "No employees match these filters." : "No employees yet."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sky-100 text-sm font-bold text-sky-700">
                            {row.profilePhoto?.url ? (
                              <img src={row.profilePhoto.url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              initials(row.fullName)
                            )}
                          </div>
                          <div className="min-w-0">
                            <b className="block truncate text-slate-900">{row.fullName || "—"}</b>
                            <small className="text-xs text-slate-500">{row.employeeId || "—"} · {row.primaryMobile || "—"}</small>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{row.designation || "—"}</div>
                        <span className="mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                          {row.department || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-700">{row.assignedBatchCount ?? 0}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${attendanceTone(row.attendanceToday)}`}>
                          {row.attendanceToday || "Not Marked"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${portalTone(row.portalLoginStatus)}`}>
                          {row.portalLoginStatus || "No Login"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone[row.status] || "border-slate-200 bg-slate-100 text-slate-600"}`}>
                          {row.status || "Active"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{formatDate(row.dateOfJoining)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Link href={`/dashboard/employees/${encodeURIComponent(row.id)}`} title="View profile" className="rounded-lg p-2 text-slate-500 transition hover:bg-sky-50 hover:text-sky-700">
                            <Eye size={16} />
                          </Link>
                          <Link href={`/dashboard/tasks?employee=${encodeURIComponent(row.id)}`} title="Assign task" className="rounded-lg p-2 text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-700">
                            <UserCheck size={16} />
                          </Link>
                          <Link href={`/dashboard/employees/${encodeURIComponent(row.id)}/edit`} title="Edit employee" className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800">
                            <Pencil size={16} />
                          </Link>
                          <Link href="/dashboard/access-control" title="Manage access" className="rounded-lg p-2 text-slate-500 transition hover:bg-amber-50 hover:text-amber-700">
                            <ShieldCheck size={16} />
                          </Link>
                          <button type="button" title="Soft delete employee" disabled={busyId === row.id} onClick={() => void softDelete(row)} className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination pagination={pagination} loading={loading} onPage={setPage} />
        </div>
      ) : (
        <div className="space-y-4">
          {loading ? (
            <div className={`${cardCls} p-10 text-center text-sm text-slate-500`}>Loading employees…</div>
          ) : rows.length === 0 ? (
            <div className={`${cardCls} p-10 text-center`}>
              <Users className="mx-auto text-slate-300" size={32} />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                {hasFilters ? "No employees match these filters." : "No employees yet."}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {rows.map((row) => (
                <div key={row.id} className={`${cardCls} flex flex-col gap-3 p-4`}>
                  <div className="flex items-start gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sky-100 text-sm font-bold text-sky-700">
                      {row.profilePhoto?.url ? (
                        <img src={row.profilePhoto.url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        initials(row.fullName)
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-slate-900">{row.fullName || "—"}</b>
                      <div className="text-xs text-slate-500">{row.employeeId || "—"} · {row.designation || "—"}</div>
                      <span className="mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                        {row.department || "—"}
                      </span>
                    </div>
                    <span className={`inline-flex shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone[row.status] || "border-slate-200 bg-slate-100 text-slate-600"}`}>
                      {row.status || "Active"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 px-3 py-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Batches</div>
                      <div className="mt-0.5 font-bold text-slate-800 tabular-nums">{row.assignedBatchCount ?? 0}</div>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-3 py-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Attendance Today</div>
                      <span className={`mt-0.5 inline-flex rounded-full border px-2 py-0.5 font-semibold ${attendanceTone(row.attendanceToday)}`}>
                        {row.attendanceToday || "Not Marked"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`inline-flex rounded-full border px-2.5 py-1 font-semibold ${portalTone(row.portalLoginStatus)}`}>
                      Portal: {row.portalLoginStatus || "No Login"}
                    </span>
                    <span className="text-slate-500">{row.primaryMobile || "—"}</span>
                  </div>
                  <div className="mt-auto flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                    <Link href={`/dashboard/employees/${encodeURIComponent(row.id)}`} className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100">
                      <Eye size={13} /> Profile
                    </Link>
                    <Link href={`/dashboard/tasks?employee=${encodeURIComponent(row.id)}`} className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                      <UserCheck size={13} /> Assign Task
                    </Link>
                    <Link href={`/dashboard/employees/${encodeURIComponent(row.id)}/edit`} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                      <Pencil size={13} /> Edit
                    </Link>
                    <Link href="/dashboard/access-control" className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100">
                      <ShieldCheck size={13} /> Access
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className={cardCls}>
            <Pagination pagination={pagination} loading={loading} onPage={setPage} />
          </div>
        </div>
      )}

      <EmployeeConfigModal
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        onSaved={(next) => {
          setConfig(next);
          void load();
        }}
      />
    </div>
  );
}

function Pagination({
  pagination,
  loading,
  onPage,
}: {
  pagination: { page: number; pages: number; total: number };
  loading: boolean;
  onPage: (next: number | ((current: number) => number)) => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
      <span>
        {pagination.total.toLocaleString("en-IN")} employee{pagination.total === 1 ? "" : "s"} · page {pagination.page} of {pagination.pages}
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={loading || pagination.page <= 1}
          onClick={() => onPage((current) => Math.max(1, current - 1))}
        >
          Previous
        </button>
        <button
          type="button"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={loading || pagination.page >= pagination.pages}
          onClick={() => onPage((current) => Math.min(pagination.pages, current + 1))}
        >
          Next
        </button>
      </div>
    </div>
  );
}
