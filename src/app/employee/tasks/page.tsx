"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, RefreshCw, AlertTriangle, History, ListTodo, CalendarDays, PauseCircle, RotateCcw, CheckSquare } from "lucide-react";

type ChecklistItem = { _id?: string; text: string; done: boolean };
type ActivityItem = { at?: string; actorName?: string; action?: string; note?: string };

type Task = {
  _id: string;
  title: string;
  description?: string;
  category?: string;
  priority?: string;
  status: string;
  taskDate: string;
  allDay?: boolean;
  startTime?: string;
  endTime?: string;
  assignedByName?: string;
  employeeRemark?: string;
  adminRemark?: string;
  checklist?: ChecklistItem[];
  activityLog?: ActivityItem[];
};

type TabKey = "today" | "upcoming" | "overdue" | "completed";

const todayIst = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Not Started",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  ON_HOLD: "On Hold",
};
const PRIORITY_LABEL: Record<string, string> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  URGENT: "Urgent",
};
const ACTION_LABEL: Record<string, string> = {
  checklist_updated: "Checklist updated",
  status_updated: "Status updated",
  remark_updated: "Remark updated",
  created: "Task assigned",
  completed: "Marked completed",
};

const secondaryBtn = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

export default function MyTasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tab, setTab] = useState<TabKey>("today");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [remarkDraft, setRemarkDraft] = useState<Record<string, string>>({});
  const [openLog, setOpenLog] = useState<Record<string, boolean>>({});
  const [focusedId, setFocusedId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/employee/tasks?tab=all", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load tasks.");
      setTasks(Array.isArray(data.items) ? data.items : []);
    } catch (e: unknown) {
      setMessage({ text: e instanceof Error ? e.message : "Unable to load tasks.", ok: false });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = new URLSearchParams(window.location.search).get("task");
    if (id) setFocusedId(id);
  }, [load]);

  const today = todayIst();

  const counts = useMemo(() => {
    const base = { today: 0, upcoming: 0, overdue: 0, completed: 0 };
    for (const task of tasks) {
      if (task.status === "COMPLETED") {
        base.completed += 1;
        continue;
      }
      if (task.taskDate === today) base.today += 1;
      else if (task.taskDate > today) base.upcoming += 1;
      else base.overdue += 1;
    }
    return base;
  }, [tasks, today]);

  const visible = useMemo(() => {
    return tasks
      .filter((task) => {
        if (focusedId === task._id) return true;
        if (tab === "completed") return task.status === "COMPLETED";
        if (task.status === "COMPLETED") return false;
        if (tab === "today") return task.taskDate === today;
        if (tab === "upcoming") return task.taskDate > today;
        return task.taskDate < today;
      })
      .sort((a, b) => (tab === "upcoming" ? a.taskDate.localeCompare(b.taskDate) : b.taskDate.localeCompare(a.taskDate)));
  }, [tasks, tab, today, focusedId]);

  const applyLocal = (id: string, patch: Partial<Task>) => {
    setTasks((prev) => prev.map((task) => (task._id === id ? { ...task, ...patch } : task)));
  };

  async function updateTask(id: string, payload: Record<string, unknown>, optimistic: Partial<Task>) {
    const before = tasks.find((task) => task._id === id);
    applyLocal(id, optimistic);
    setSavingIds((prev) => new Set(prev).add(id));
    setMessage(null);
    try {
      const res = await fetch(`/api/employee/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to update task.");
      setMessage({ text: "Task updated successfully.", ok: true });
    } catch (e: unknown) {
      if (before) applyLocal(id, before);
      setMessage({ text: e instanceof Error ? e.message : "Unable to update task.", ok: false });
    } finally {
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  const tabs: Array<{ key: TabKey; label: string; icon: typeof CalendarDays }> = [
    { key: "today", label: "Today", icon: CalendarDays },
    { key: "upcoming", label: "Upcoming", icon: Clock3 },
    { key: "overdue", label: "Overdue", icon: AlertTriangle },
    { key: "completed", label: "Completed", icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-gradient-to-r from-[#102a43] to-[#1e4976] px-5 py-5 text-white shadow-sm">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-200">My Tasks · IST</div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">All-Day Task Board</h1>
          <p className="mt-1 text-xs text-sky-100">Tasks assigned by Super Admin or Office Admin. Update status, checklist and remarks here.</p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/25 disabled:opacity-60">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => { setTab(key); setFocusedId(""); }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${tab === key && !focusedId ? "bg-[#102a43] text-white shadow-sm" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            <Icon size={15} /> {label}
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${tab === key && !focusedId ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>{counts[key]}</span>
          </button>
        ))}
      </div>

      {message ? <div role="status" className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${message.ok ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700"}`}>
        <ListTodo size={16} /> {message.text}
      </div> : null}

      <div className="space-y-4">
        {loading && !tasks.length ? (
          <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"><div className="h-5 w-1/3 rounded bg-slate-200" /><div className="mt-4 h-4 w-2/3 rounded bg-slate-100" /><div className="mt-6 h-9 w-full rounded bg-slate-100" /></div>)}</div>
        ) : null}

        {visible.map((task) => {
          const checklist = Array.isArray(task.checklist) ? task.checklist : [];
          const doneCount = checklist.filter((item) => item.done).length;
          const saving = savingIds.has(task._id);
          const log = Array.isArray(task.activityLog) ? task.activityLog : [];
          const status = STATUS_LABEL[task.status] || task.status.replace(/_/g, " ");
          const priority = String(task.priority || "MEDIUM").toUpperCase();
          return (
            <section key={task._id} id={focusedId === task._id ? `task-${task._id}` : undefined} className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition ${focusedId === task._id ? "border-blue-400 ring-2 ring-blue-100" : "border-slate-200"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-[#102a43]">{task.title}</h2>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${priority === "HIGH" || priority === "URGENT" ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-slate-100 text-slate-700"}`}>{PRIORITY_LABEL[priority] || priority}</span>
                    {checklist.length > 0 ? <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700"><CheckSquare size={11} /> {doneCount}/{checklist.length}</span> : null}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-600">
                    <span>{task.category || "General"}</span>
                    <span className="inline-flex items-center gap-1"><CalendarDays size={12} /> {task.taskDate}</span>
                    <span className="inline-flex items-center gap-1"><Clock3 size={12} /> {task.allDay ? "All day" : `${task.startTime || "—"} – ${task.endTime || "—"}`}</span>
                  </div>
                  {task.description ? <p className="mt-2 text-sm text-slate-700">{task.description}</p> : null}
                  <p className="mt-2 text-xs text-slate-500">
                    Assigned by: <b className="text-slate-700">{task.assignedByName || "Admin"}</b>
                    {task.adminRemark ? ` · Admin note: ${task.adminRemark}` : ""}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ring-1 ${task.status === "COMPLETED" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : task.status === "IN_PROGRESS" ? "bg-blue-50 text-blue-700 ring-blue-200" : task.status === "ON_HOLD" ? "bg-amber-50 text-amber-700 ring-amber-200" : "bg-slate-100 text-slate-600 ring-slate-200"}`}>{status}</span>
              </div>

              <div className="p-5">
                {checklist.length > 0 ? (
                  <div className="mb-4 grid gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    {checklist.map((item, idx) => (
                      <label key={String(item._id || idx)} className="flex cursor-pointer items-center gap-2.5 text-sm">
                        <input
                          type="checkbox"
                          checked={Boolean(item.done)}
                          onChange={(e) => {
                            const next = checklist.map((c, i) => (i === idx ? { ...c, done: e.target.checked } : c));
                            const done = next.filter((c) => c.done).length;
                            void updateTask(
                              task._id,
                              { checklist: next.map((c) => ({ _id: c._id, text: c.text, done: c.done })) },
                              { checklist: next, activityLog: [...log, { at: new Date().toISOString(), action: "checklist_updated", note: `${done}/${next.length} done` }] },
                            );
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className={item.done ? "text-slate-400 line-through" : "font-medium text-[#102a43]"}>{item.text}</span>
                      </label>
                    ))}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  {task.status !== "IN_PROGRESS" && task.status !== "COMPLETED" ? (
                    <button disabled={saving} onClick={() => void updateTask(task._id, { status: "IN_PROGRESS" }, { status: "IN_PROGRESS" })} className={secondaryBtn}><Clock3 size={14} /> Start Task</button>
                  ) : null}
                  {task.status !== "COMPLETED" ? (
                    <button disabled={saving} onClick={() => void updateTask(task._id, { status: "COMPLETED" }, { status: "COMPLETED" })} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"><CheckCircle2 size={14} /> Mark Completed</button>
                  ) : (
                    <button disabled={saving} onClick={() => void updateTask(task._id, { status: "PENDING" }, { status: "PENDING" })} className={secondaryBtn}><RotateCcw size={14} /> Reopen</button>
                  )}
                  {task.status !== "COMPLETED" && task.status !== "ON_HOLD" ? (
                    <button disabled={saving} onClick={() => void updateTask(task._id, { status: "ON_HOLD" }, { status: "ON_HOLD" })} className={secondaryBtn}><PauseCircle size={14} /> Put On Hold</button>
                  ) : null}
                  <input
                    placeholder="Add completion or progress remark"
                    value={remarkDraft[task._id] ?? task.employeeRemark ?? ""}
                    onChange={(e) => setRemarkDraft((prev) => ({ ...prev, [task._id]: e.target.value }))}
                    onBlur={(e) => {
                      const value = e.target.value.trim();
                      if (value !== (task.employeeRemark || "")) {
                        void updateTask(task._id, { employeeRemark: value }, { employeeRemark: value });
                      }
                      setRemarkDraft((prev) => {
                        const next = { ...prev };
                        delete next[task._id];
                        return next;
                      });
                    }}
                    className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                  <button type="button" onClick={() => setOpenLog((prev) => ({ ...prev, [task._id]: !prev[task._id] }))} className={secondaryBtn}><History size={14} /> History ({log.length})</button>
                </div>

                {openLog[task._id] ? (
                  <div className="mt-4 grid gap-2 border-t border-slate-100 pt-3">
                    {log.length === 0 ? <span className="text-xs font-semibold text-slate-500">No activity yet.</span> : null}
                    {[...log].reverse().map((entry, index) => (
                      <div key={index} className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="font-semibold tabular-nums text-slate-400">
                          {entry.at ? new Date(entry.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}
                        </span>
                        <b className="text-[#102a43]">{entry.actorName || "System"}</b>
                        <span>{ACTION_LABEL[entry.action || ""] || String(entry.action || "").replace(/_/g, " ")}</span>
                        {entry.note ? <span>· {entry.note}</span> : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </section>
          );
        })}

        {!loading && !visible.length ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
            <ListTodo size={28} className="mx-auto text-slate-400" />
            <h3 className="mt-2 text-base font-extrabold text-[#102a43]">No tasks found</h3>
            <p className="mt-1 text-xs font-semibold text-slate-500">There are no tasks in this view.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
