"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Employee = { id: string; employeeId: string; name: string; department: string; designation: string; status: string };

type ChecklistItem = { _id?: string; text: string; done: boolean };

type Task = {
  _id: string;
  title: string;
  description?: string;
  category?: string;
  priority: string;
  status: string;
  taskDate: string;
  allDay?: boolean;
  startTime?: string;
  endTime?: string;
  assignedToEmployeeId?: string;
  assignedToName?: string;
  assignedToEmployeeCode?: string;
  assignedByName?: string;
  employeeRemark?: string;
  adminRemark?: string;
  checklist?: ChecklistItem[];
  recurrence?: string;
};

type MatrixTask = {
  id: string;
  title: string;
  description?: string;
  category?: string;
  status: string;
  priority: string;
  allDay?: boolean;
  startTime?: string;
  endTime?: string;
  checklist?: ChecklistItem[];
  employeeRemark?: string;
  adminRemark?: string;
};

type MatrixRow = {
  employeeMongoId: string;
  employeeId: string;
  name: string;
  department: string;
  designation: string;
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  tasks: MatrixTask[];
};

type Summary = {
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  onHold: number;
  overdue?: number;
};

const todayIst = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const PRIORITY_TONE: Record<string, string> = {
  URGENT: "bg-rose-50 text-rose-700 border-rose-200",
  HIGH: "bg-amber-50 text-amber-700 border-amber-200",
  MEDIUM: "bg-sky-50 text-sky-700 border-sky-200",
  LOW: "bg-slate-100 text-slate-600 border-slate-200",
};
const PRIORITY_STRIPE: Record<string, string> = {
  URGENT: "border-l-rose-500",
  HIGH: "border-l-amber-500",
  MEDIUM: "border-l-sky-500",
  LOW: "border-l-slate-400",
};
const STATUS_TONE: Record<string, string> = {
  COMPLETED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  IN_PROGRESS: "bg-sky-50 text-sky-700 border-sky-200",
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  ON_HOLD: "bg-orange-50 text-orange-700 border-orange-200",
  CANCELLED: "bg-slate-100 text-slate-500 border-slate-200",
};

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100";
const cardCls = "rounded-2xl border border-slate-200 bg-white shadow-sm";

function StatusPill({ status }: { status: string }) {
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_TONE[status] || STATUS_TONE.PENDING}`}>
      {status.replace("_", " ")}
    </span>
  );
}

function PriorityPill({ priority }: { priority: string }) {
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${PRIORITY_TONE[priority] || PRIORITY_TONE.MEDIUM}`}>
      {priority}
    </span>
  );
}

export default function EmployeeTaskCommandCenter() {
  const [date, setDate] = useState(todayIst());
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [view, setView] = useState<"matrix" | "board">("matrix");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [matrix, setMatrix] = useState<MatrixRow[]>([]);
  const [summary, setSummary] = useState<Summary>({ total: 0, completed: 0, inProgress: 0, pending: 0, onHold: 0, overdue: 0 });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [checklistInput, setChecklistInput] = useState("");

  const [form, setForm] = useState({
    title: "",
    description: "",
    category: "General",
    priority: "MEDIUM" as "LOW" | "MEDIUM" | "HIGH" | "URGENT",
    target: "SINGLE" as "SINGLE" | "MULTIPLE" | "DEPARTMENT" | "ALL_EMPLOYEES",
    employeeId: "",
    employeeIds: [] as string[],
    department: "",
    taskDate: todayIst(),
    allDay: true,
    startTime: "",
    endTime: "",
    recurrence: "NONE" as "NONE" | "DAILY" | "WEEKLY" | "MONTHLY",
    checklist: [] as string[],
    adminRemark: "",
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const preselect = new URLSearchParams(window.location.search).get("employee");
    if (!preselect) return;
    setEmployeeFilter(preselect);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (fromDate && toDate) {
        params.set("from", fromDate);
        params.set("to", toDate);
      } else {
        params.set("date", date);
      }
      if (statusFilter) params.set("status", statusFilter);
      if (priorityFilter) params.set("priority", priorityFilter);
      if (departmentFilter) params.set("department", departmentFilter);
      if (employeeFilter) params.set("employeeId", employeeFilter);
      if (debouncedSearch) params.set("q", debouncedSearch);
      const res = await fetch(`/api/admin/employee-tasks?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load tasks.");
      const emps: Employee[] = data.employees || [];
      setEmployees(emps);
      setTasks(data.tasks || []);
      setMatrix(data.matrix || []);
      setSummary(data.summary || { total: 0, completed: 0, inProgress: 0, pending: 0, onHold: 0, overdue: 0 });
      if (employeeFilter && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("employee") === employeeFilter) {
        setForm((f) => ({ ...f, target: "SINGLE", employeeId: employeeFilter, taskDate: date }));
        setDrawerOpen(true);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Unable to load.");
    } finally {
      setLoading(false);
    }
  }, [date, fromDate, toDate, statusFilter, priorityFilter, departmentFilter, employeeFilter, debouncedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const departments = useMemo(() => [...new Set(employees.map((e) => e.department).filter(Boolean))].sort(), [employees]);

  const completionPct = summary.total ? Math.round((summary.completed / summary.total) * 100) : 0;

  function openDrawer() {
    setForm((f) => ({ ...f, taskDate: date, target: employeeFilter ? "SINGLE" : f.target, employeeId: employeeFilter || f.employeeId }));
    setDrawerOpen(true);
  }

  function addChecklistItem() {
    const text = checklistInput.trim();
    if (!text) return;
    setForm((f) => ({ ...f, checklist: [...f.checklist, text] }));
    setChecklistInput("");
  }

  function moveChecklist(index: number, dir: -1 | 1) {
    setForm((f) => {
      const next = [...f.checklist];
      const target = index + dir;
      if (target < 0 || target >= next.length) return f;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...f, checklist: next };
    });
  }

  async function submitAssign() {
    setSaving(true);
    setError("");
    setMsg("");
    try {
      const assignmentScope = form.target === "SINGLE" || form.target === "MULTIPLE" ? "INDIVIDUAL" : form.target;
      const employeeIds = form.target === "SINGLE" ? [form.employeeId].filter(Boolean) : form.target === "MULTIPLE" ? form.employeeIds : [];
      if (assignmentScope === "INDIVIDUAL" && !employeeIds.length) throw new Error("Select at least one employee.");
      if (form.target === "DEPARTMENT" && !form.department) throw new Error("Select a department.");
      const res = await fetch("/api/admin/employee-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          category: form.category || "General",
          priority: form.priority,
          assignmentScope,
          employeeIds,
          department: form.department,
          taskDate: form.taskDate,
          allDay: form.allDay,
          startTime: form.allDay ? "" : form.startTime,
          endTime: form.allDay ? "" : form.endTime,
          recurrence: form.recurrence,
          checklist: form.checklist,
          adminRemark: form.adminRemark,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to assign task.");
      setMsg(`Task assigned to ${data.created} employee(s).`);
      setForm((f) => ({ ...f, title: "", description: "", checklist: [], adminRemark: "", employeeIds: [] }));
      setChecklistInput("");
      setDrawerOpen(false);
      setDate(form.taskDate);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to assign task.");
    } finally {
      setSaving(false);
    }
  }

  async function patchTask(id: string, payload: Record<string, unknown>) {
    const res = await fetch(`/api/admin/employee-tasks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Update failed.");
      return;
    }
    await load();
  }

  async function deleteTask(id: string) {
    if (!confirm("Delete this task? This removes it from the active task board.")) return;
    const res = await fetch(`/api/admin/employee-tasks/${id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Delete failed.");
      return;
    }
    await load();
  }

  async function cloneDailyTasks() {
    const sourceDate = shiftDate(date, -1);
    setCloning(true);
    setError("");
    setMsg("");
    try {
      const res = await fetch(`/api/admin/employee-tasks?date=${sourceDate}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to read previous day's tasks.");
      const sourceTasks: Task[] = data.tasks || [];
      if (!sourceTasks.length) {
        setMsg(`No tasks found on ${sourceDate} to clone.`);
        return;
      }
      if (!confirm(`Clone ${sourceTasks.length} task(s) from ${sourceDate} to ${date}?`)) return;
      let created = 0;
      for (const task of sourceTasks) {
        if (!task.assignedToEmployeeId) continue;
        const post = await fetch("/api/admin/employee-tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: task.title,
            description: task.description || "",
            category: task.category || "General",
            priority: task.priority || "MEDIUM",
            assignmentScope: "INDIVIDUAL",
            employeeIds: [task.assignedToEmployeeId],
            taskDate: date,
            allDay: task.allDay !== false,
            startTime: task.startTime || "",
            endTime: task.endTime || "",
            recurrence: task.recurrence || "NONE",
            checklist: (task.checklist || []).map((item) => item.text).filter(Boolean),
            adminRemark: task.adminRemark || "",
          }),
        });
        if (post.ok) created += 1;
      }
      setMsg(`Cloned ${created} task(s) from ${sourceDate} to ${date}.`);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Unable to clone tasks.");
    } finally {
      setCloning(false);
    }
  }

  const statusQuickActions = (task: Task) => (
    <div className="flex flex-wrap gap-1.5">
      {task.status !== "COMPLETED" && (
        <button type="button" className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700" onClick={() => void patchTask(task._id, { status: "COMPLETED" })}>
          Verify / Done
        </button>
      )}
      {task.status !== "PENDING" && (
        <button type="button" className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50" onClick={() => void patchTask(task._id, { status: "PENDING" })}>
          Reopen
        </button>
      )}
      <button
        type="button"
        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        onClick={() => {
          const remark = prompt("Admin remark:", task.adminRemark || "");
          if (remark !== null) void patchTask(task._id, { adminRemark: remark });
        }}
      >
        Remark
      </button>
      <button type="button" className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50" onClick={() => void deleteTask(task._id)}>
        Delete
      </button>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">Operations / Task Command</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Employee Task Assignment</h1>
          <p className="mt-1 text-sm text-slate-500">
            Assign all-day or timed tasks to one, many, a department, or all employees. Monitor completion by employee and date.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50" onClick={() => setDate((d) => shiftDate(d, -1))}>Prev</button>
          <input type="date" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" value={date} onChange={(e) => { if (e.target.value) { setFromDate(""); setToDate(""); setDate(e.target.value); } }} aria-label="Task date" />
          <button type="button" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50" onClick={() => { setFromDate(""); setToDate(""); setDate(todayIst()); }}>Today</button>
          <button type="button" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50" onClick={() => setDate((d) => shiftDate(d, 1))}>Next</button>
          <button type="button" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50" onClick={() => void cloneDailyTasks()} disabled={cloning}>
            {cloning ? "Cloning…" : "Clone Daily Tasks"}
          </button>
          <button type="button" className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800" onClick={openDrawer}>
            + Assign Task
          </button>
        </div>
      </div>

      <div className={`${cardCls} p-4`}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_1fr_1fr_1fr]">
          <input className={inputCls} placeholder="Search task title, description or employee" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className={inputCls} value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)}>
            <option value="">All employees</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>{emp.name} ({emp.employeeId || "—"})</option>
            ))}
          </select>
          <select className={inputCls} value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)}>
            <option value="">All departments</option>
            {departments.map((dept) => <option key={dept} value={dept}>{dept}</option>)}
          </select>
          <select className={inputCls} value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
            <option value="">All priorities</option>
            {["URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className={inputCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            {["PENDING", "IN_PROGRESS", "COMPLETED", "ON_HOLD", "CANCELLED"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
          </select>
          <div className="flex items-center gap-1">
            <input type="date" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="Range from" title="Range from" />
            <input type="date" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="Range to" title="Range to" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500">
            {fromDate && toDate ? `Range ${fromDate} → ${toDate}` : `Date ${date} · IST`}
            {employeeFilter ? ` · Filtered to ${employees.find((e) => e.id === employeeFilter)?.name || "employee"}` : ""}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" className="text-xs font-semibold text-sky-700 hover:underline" onClick={() => { setSearch(""); setStatusFilter(""); setPriorityFilter(""); setDepartmentFilter(""); setEmployeeFilter(""); setFromDate(""); setToDate(""); }}>Clear filters</button>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button type="button" onClick={() => setView("matrix")} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === "matrix" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>Employee Matrix</button>
              <button type="button" onClick={() => setView("board")} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === "board" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>Task Board</button>
            </div>
          </div>
        </div>
      </div>

      {error ? <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}
      {msg ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{msg}</div> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className={`${cardCls} p-4`}>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Assigned</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{summary.total || 0}</div>
        </div>
        <div className={`${cardCls} p-4`}>
          <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Completed</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">{summary.completed || 0}</div>
        </div>
        <div className={`${cardCls} p-4`}>
          <div className="text-xs font-semibold uppercase tracking-wide text-sky-700">In Progress</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-sky-700">{summary.inProgress || 0}</div>
        </div>
        <div className={`${cardCls} p-4`}>
          <div className="text-xs font-semibold uppercase tracking-wide text-amber-700">Pending</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-amber-700">{summary.pending || 0}</div>
        </div>
        <div className={`${cardCls} p-4`}>
          <div className="text-xs font-semibold uppercase tracking-wide text-rose-700">Overdue</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-rose-700">{summary.overdue || 0}</div>
        </div>
        <div className={`${cardCls} p-4`}>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Completion</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{completionPct}%</div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${completionPct}%` }} />
          </div>
        </div>
      </div>

      {view === "matrix" ? (
        <div className="space-y-3">
          {loading && !matrix.length ? (
            <div className={`${cardCls} p-10 text-center text-sm text-slate-500`}>Loading tasks…</div>
          ) : matrix.length === 0 ? (
            <div className={`${cardCls} p-10 text-center text-sm text-slate-500`}>No employee task rows for this date/filter.</div>
          ) : (
            matrix.map((row) => {
              const pct = row.total ? Math.round((row.completed / row.total) * 100) : 0;
              const open = Boolean(expanded[row.employeeMongoId]);
              return (
                <div key={row.employeeMongoId} className={cardCls}>
                  <button
                    type="button"
                    className="flex w-full flex-col gap-3 p-4 text-left sm:flex-row sm:items-center"
                    onClick={() => setExpanded((prev) => ({ ...prev, [row.employeeMongoId]: !prev[row.employeeMongoId] }))}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-700">
                        {(row.name || "E").slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <b className="block truncate text-slate-900">{row.name || "Employee"}</b>
                        <div className="text-xs text-slate-500">{row.employeeId || "—"} · {row.designation || "—"} · {row.department || "—"}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="w-36">
                        <div className="flex justify-between text-xs font-semibold text-slate-600">
                          <span>{row.completed} / {row.total} completed</span>
                          <span className="tabular-nums">{pct}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div className={`h-full rounded-full ${pct === 100 ? "bg-emerald-500" : "bg-sky-500"}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-slate-500">{open ? "Hide ▴" : "View ▾"}</span>
                    </div>
                  </button>
                  {open && (
                    <div className="border-t border-slate-100 p-4">
                      <div className="grid gap-2">
                        {(row.tasks || []).map((task) => {
                          const done = (task.checklist || []).filter((c) => c.done).length;
                          return (
                            <div key={task.id} className={`flex flex-col gap-2 rounded-xl border border-slate-200 border-l-4 p-3 sm:flex-row sm:items-center sm:justify-between ${PRIORITY_STRIPE[task.priority] || PRIORITY_STRIPE.MEDIUM}`}>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <b className="text-sm text-slate-900">{task.title}</b>
                                  <PriorityPill priority={task.priority} />
                                  <StatusPill status={task.status} />
                                  {Array.isArray(task.checklist) && task.checklist.length > 0 ? (
                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{done}/{task.checklist.length} checklist</span>
                                  ) : null}
                                </div>
                                <div className="mt-1 text-xs text-slate-500">
                                  {task.category || "General"} · {task.allDay ? "All day" : `${task.startTime || "—"} – ${task.endTime || "—"}`}
                                </div>
                                {task.employeeRemark ? <div className="mt-1 text-xs text-slate-600">Employee: {task.employeeRemark}</div> : null}
                                {task.adminRemark ? <div className="mt-1 text-xs text-slate-500">Admin: {task.adminRemark}</div> : null}
                              </div>
                              {statusQuickActions(task as unknown as Task)}
                            </div>
                          );
                        })}
                        {(!row.tasks || row.tasks.length === 0) && <div className="text-xs text-slate-500">No tasks for this date.</div>}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className={cardCls}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Assigned To</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Checklist</th>
                  <th className="px-4 py-3">Remarks</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => {
                  const done = (task.checklist || []).filter((c) => c.done).length;
                  return (
                    <tr key={task._id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                      <td className={`border-l-4 px-4 py-3 ${PRIORITY_STRIPE[task.priority] || PRIORITY_STRIPE.MEDIUM}`}>
                        <b>{task.title}</b>
                        <div className="mt-1 text-xs text-slate-500">
                          {task.category || "General"} · {task.allDay ? "All day" : `${task.startTime || "—"} – ${task.endTime || "—"}`} · {task.taskDate}
                        </div>
                        {task.description ? <div className="mt-1 max-w-md text-xs text-slate-600">{task.description}</div> : null}
                      </td>
                      <td className="px-4 py-3">
                        <b>{task.assignedToName || "—"}</b>
                        <div className="text-xs text-slate-500">{task.assignedToEmployeeCode || ""}</div>
                      </td>
                      <td className="px-4 py-3"><PriorityPill priority={task.priority} /></td>
                      <td className="px-4 py-3"><StatusPill status={task.status} /></td>
                      <td className="px-4 py-3 tabular-nums">
                        {Array.isArray(task.checklist) && task.checklist.length ? `${done}/${task.checklist.length}` : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {task.employeeRemark ? <div>Emp: {task.employeeRemark}</div> : null}
                        {task.adminRemark ? <div className="text-slate-500">Admin: {task.adminRemark}</div> : null}
                        {!task.employeeRemark && !task.adminRemark ? "—" : null}
                      </td>
                      <td className="px-4 py-3 text-right">{statusQuickActions(task)}</td>
                    </tr>
                  );
                })}
                {!tasks.length && (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">No tasks for this date/filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={() => setDrawerOpen(false)}>
          <div className="h-full w-full max-w-xl overflow-y-auto bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-sky-700">Assign Task</div>
                <div className="text-sm font-bold text-slate-900">New task for selected employees</div>
              </div>
              <button type="button" className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50" onClick={() => setDrawerOpen(false)}>Close</button>
            </div>
            <div className="space-y-4 p-5">
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Target</div>
                <div className="flex flex-wrap gap-2">
                  {([
                    ["SINGLE", "Single Employee"],
                    ["MULTIPLE", "Multiple Employees"],
                    ["DEPARTMENT", "Department"],
                    ["ALL_EMPLOYEES", "All Employees (Broadcast)"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, target: key }))}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${form.target === key ? "border-sky-700 bg-sky-700 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {form.target === "SINGLE" && (
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Employee</span>
                  <select className={inputCls} value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
                    <option value="">Select employee</option>
                    {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name} ({emp.employeeId || "—"} · {emp.department || "—"})</option>)}
                  </select>
                </label>
              )}
              {form.target === "MULTIPLE" && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Employees ({form.employeeIds.length})</span>
                    <div className="flex gap-2">
                      <button type="button" className="text-xs font-semibold text-sky-700 hover:underline" onClick={() => setForm((f) => ({ ...f, employeeIds: employees.map((e) => e.id) }))}>Select all</button>
                      <button type="button" className="text-xs font-semibold text-slate-500 hover:underline" onClick={() => setForm((f) => ({ ...f, employeeIds: [] }))}>Clear</button>
                    </div>
                  </div>
                  <div className="grid max-h-48 grid-cols-1 gap-1 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2">
                    {employees.map((emp) => (
                      <label key={emp.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={form.employeeIds.includes(emp.id)}
                          onChange={() => setForm((f) => ({ ...f, employeeIds: f.employeeIds.includes(emp.id) ? f.employeeIds.filter((x) => x !== emp.id) : [...f.employeeIds, emp.id] }))}
                        />
                        <span><b>{emp.name}</b> <span className="text-slate-500">({emp.department || "—"})</span></span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {form.target === "DEPARTMENT" && (
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Department</span>
                  <select className={inputCls} value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
                    <option value="">Select department</option>
                    {departments.map((dept) => <option key={dept} value={dept}>{dept}</option>)}
                  </select>
                </label>
              )}
              {form.target === "ALL_EMPLOYEES" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  This task will be assigned to every active employee.
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Title</span>
                  <input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Follow up pending admissions" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Category</span>
                  <input className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="General / Admissions / Fees" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Date (IST)</span>
                  <input type="date" className={inputCls} value={form.taskDate} onChange={(e) => setForm({ ...form, taskDate: e.target.value })} />
                </label>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Priority</div>
                <div className="flex flex-wrap gap-2">
                  {(["LOW", "MEDIUM", "HIGH", "URGENT"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setForm({ ...form, priority: p })}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${form.priority === p ? `${PRIORITY_TONE[p]} ring-2 ring-offset-1` : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex items-center gap-2 sm:col-span-1">
                  <input type="checkbox" checked={form.allDay} onChange={(e) => setForm({ ...form, allDay: e.target.checked })} />
                  <span className="text-sm font-semibold text-slate-700">All-Day task</span>
                </label>
                {!form.allDay && (
                  <>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Start time</span>
                      <input type="time" className={inputCls} value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">End time</span>
                      <input type="time" className={inputCls} value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
                    </label>
                  </>
                )}
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Recurrence</span>
                <select className={inputCls} value={form.recurrence} onChange={(e) => setForm({ ...form, recurrence: e.target.value as "NONE" | "DAILY" | "WEEKLY" | "MONTHLY" })}>
                  <option value="NONE">One-Time</option>
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Description</span>
                <textarea className={inputCls} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Task details / instructions" />
              </label>

              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Checklist builder</div>
                <div className="flex gap-2">
                  <input
                    className={inputCls}
                    value={checklistInput}
                    onChange={(e) => setChecklistInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addChecklistItem();
                      }
                    }}
                    placeholder="Add checklist item and press Enter"
                  />
                  <button type="button" className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={addChecklistItem}>Add</button>
                </div>
                {form.checklist.length > 0 ? (
                  <ul className="mt-2 space-y-1.5">
                    {form.checklist.map((item, index) => (
                      <li key={`${item}-${index}`} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-500">{index + 1}</span>
                        <span className="min-w-0 flex-1 truncate">{item}</span>
                        <button type="button" className="text-xs text-slate-400 hover:text-slate-700" onClick={() => moveChecklist(index, -1)} aria-label="Move up">↑</button>
                        <button type="button" className="text-xs text-slate-400 hover:text-slate-700" onClick={() => moveChecklist(index, 1)} aria-label="Move down">↓</button>
                        <button type="button" className="text-xs font-semibold text-rose-500 hover:text-rose-700" onClick={() => setForm((f) => ({ ...f, checklist: f.checklist.filter((_, i) => i !== index) }))}>Remove</button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">No checklist items yet.</p>
                )}
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Admin remark (optional)</span>
                <input className={inputCls} value={form.adminRemark} onChange={(e) => setForm({ ...form, adminRemark: e.target.value })} placeholder="Visible to admin; also shown to employee as note" />
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50" onClick={() => setDrawerOpen(false)}>Cancel</button>
                <button type="button" className="rounded-xl bg-sky-700 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60" disabled={saving || form.title.trim().length < 2} onClick={() => void submitAssign()}>
                  {saving ? "Assigning…" : "Assign Task"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="text-xs text-slate-500">
        Employee view: <Link href="/employee/tasks" className="font-semibold text-sky-700 hover:underline">My Tasks</Link>
      </div>
    </div>
  );
}
