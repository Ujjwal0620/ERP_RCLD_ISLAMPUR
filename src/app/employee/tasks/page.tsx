"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, RefreshCw, AlertTriangle, History } from "lucide-react";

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

export default function MyTasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tab, setTab] = useState<TabKey>("today");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [remarkDraft, setRemarkDraft] = useState<Record<string, string>>({});
  const [openLog, setOpenLog] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const res = await fetch("/api/employee/tasks?tab=all", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load tasks.");
      setTasks(Array.isArray(data.items) ? data.items : []);
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : "Unable to load tasks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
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
        if (tab === "completed") return task.status === "COMPLETED";
        if (task.status === "COMPLETED") return false;
        if (tab === "today") return task.taskDate === today;
        if (tab === "upcoming") return task.taskDate > today;
        return task.taskDate < today;
      })
      .sort((a, b) => (tab === "upcoming" ? a.taskDate.localeCompare(b.taskDate) : b.taskDate.localeCompare(a.taskDate)));
  }, [tasks, tab, today]);

  const applyLocal = (id: string, patch: Partial<Task>) => {
    setTasks((prev) => prev.map((task) => (task._id === id ? { ...task, ...patch } : task)));
  };

  async function updateTask(id: string, payload: Record<string, unknown>, optimistic: Partial<Task>) {
    const before = tasks.find((task) => task._id === id);
    applyLocal(id, optimistic);
    setSavingIds((prev) => new Set(prev).add(id));
    setMessage("");
    try {
      const res = await fetch(`/api/employee/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to update task.");
    } catch (e: unknown) {
      if (before) applyLocal(id, before);
      setMessage(e instanceof Error ? e.message : "Unable to update task.");
    } finally {
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">MY TASKS</span>
          <h1>All-Day Task Board</h1>
          <p>Tasks assigned by Super Admin / Office Admin. Update status, checklist and remarks here.</p>
        </div>
        <button className="ghost-btn" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {(["today", "upcoming", "overdue", "completed"] as const).map((key) => (
          <button
            key={key}
            type="button"
            className={tab === key ? "primary-btn" : "ghost-btn"}
            onClick={() => setTab(key)}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            {key[0].toUpperCase() + key.slice(1)}
            <span
              style={{
                borderRadius: 999,
                padding: "1px 7px",
                fontSize: 11,
                fontWeight: 800,
                background: tab === key ? "rgba(255,255,255,0.22)" : "#eef2f7",
                color: tab === key ? "#fff" : "#475569",
              }}
            >
              {counts[key]}
            </span>
          </button>
        ))}
      </div>

      {message ? <div className="notice-panel" role="alert"><b>Task update</b><p>{message}</p></div> : null}

      <div style={{ display: "grid", gap: 12 }}>
        {loading && !tasks.length ? <div className="panel"><p style={{ margin: 0, color: "var(--muted)" }}>Loading tasks…</p></div> : null}
        {visible.map((task) => {
          const checklist = Array.isArray(task.checklist) ? task.checklist : [];
          const doneCount = checklist.filter((item) => item.done).length;
          const saving = savingIds.has(task._id);
          const log = Array.isArray(task.activityLog) ? task.activityLog : [];
          return (
            <section key={task._id} className="panel">
              <div className="panel-head">
                <div>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                    <h3 style={{ marginBottom: 0 }}>{task.title}</h3>
                    <span className="status-pill" style={{ fontSize: 11 }}>
                      {task.priority || "MEDIUM"}
                    </span>
                    {checklist.length > 0 ? (
                      <span style={{ fontSize: 11, fontWeight: 700, color: "#475569", background: "#eef2f7", borderRadius: 999, padding: "2px 8px" }}>
                        {doneCount}/{checklist.length}
                      </span>
                    ) : null}
                  </div>
                  <p style={{ marginTop: 4 }}>
                    {task.category || "General"} · {task.taskDate} · {task.allDay ? "All day" : `${task.startTime || "—"} – ${task.endTime || "—"}`}
                  </p>
                  {task.description ? <p style={{ marginTop: 6 }}>{task.description}</p> : null}
                  <p style={{ marginTop: 6, fontSize: 12, color: "var(--muted)" }}>
                    Assigned by: {task.assignedByName || "Admin"}
                    {task.adminRemark ? ` · Admin note: ${task.adminRemark}` : ""}
                  </p>
                </div>
                <span className={`status-pill ${task.status === "COMPLETED" ? "ok" : ""}`}>
                  {task.status.replace("_", " ")}
                </span>
              </div>

              {checklist.length > 0 ? (
                <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
                  {checklist.map((item, idx) => (
                    <label key={String(item._id || idx)} style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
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
                      />
                      <span style={{ textDecoration: item.done ? "line-through" : "none", color: item.done ? "var(--muted)" : undefined }}>{item.text}</span>
                    </label>
                  ))}
                </div>
              ) : null}

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                {task.status !== "IN_PROGRESS" && task.status !== "COMPLETED" ? (
                  <button
                    className="ghost-btn"
                    disabled={saving}
                    onClick={() => void updateTask(task._id, { status: "IN_PROGRESS" }, { status: "IN_PROGRESS" })}
                  >
                    <Clock3 size={14} /> Start Task
                  </button>
                ) : null}
                {task.status !== "COMPLETED" ? (
                  <button
                    className="primary-btn"
                    disabled={saving}
                    onClick={() => void updateTask(task._id, { status: "COMPLETED" }, { status: "COMPLETED" })}
                  >
                    <CheckCircle2 size={14} /> Mark Completed
                  </button>
                ) : (
                  <button
                    className="ghost-btn"
                    disabled={saving}
                    onClick={() => void updateTask(task._id, { status: "PENDING" }, { status: "PENDING" })}
                  >
                    Reopen
                  </button>
                )}
                {task.status !== "COMPLETED" && task.status !== "ON_HOLD" ? (
                  <button
                    className="ghost-btn"
                    disabled={saving}
                    onClick={() => void updateTask(task._id, { status: "ON_HOLD" }, { status: "ON_HOLD" })}
                  >
                    <AlertTriangle size={14} /> Hold
                  </button>
                ) : null}
                <input
                  placeholder="Add completion/progress remark"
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
                  style={{ minWidth: 240, flex: 1, border: "1px solid #cbd5e1", borderRadius: 8, padding: "6px 10px" }}
                />
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setOpenLog((prev) => ({ ...prev, [task._id]: !prev[task._id] }))}
                  title="Activity history"
                >
                  <History size={14} /> History ({log.length})
                </button>
              </div>

              {openLog[task._id] ? (
                <div style={{ marginTop: 10, borderTop: "1px solid #e2e8f0", paddingTop: 10, display: "grid", gap: 4 }}>
                  {log.length === 0 ? <span style={{ fontSize: 12, color: "var(--muted)" }}>No activity yet.</span> : null}
                  {[...log].reverse().map((entry, index) => (
                    <div key={index} style={{ fontSize: 12, color: "#475569", display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ color: "var(--muted)", fontVariantNumeric: "tabular-nums" }}>
                        {entry.at ? new Date(entry.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}
                      </span>
                      <b>{entry.actorName || "System"}</b>
                      <span>{String(entry.action || "").replace("_", " ")}</span>
                      {entry.note ? <span>· {entry.note}</span> : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          );
        })}
        {!loading && !visible.length ? (
          <div className="notice-panel">
            <b>No tasks found</b>
            <p>There are no tasks in this view.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
