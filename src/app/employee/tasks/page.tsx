"use client";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, RefreshCw, AlertTriangle } from "lucide-react";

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
  checklist?: { _id?: string; text: string; done: boolean }[];
};

const localDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function MyTasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tab, setTab] = useState<"today" | "upcoming" | "overdue" | "completed" | "all">("today");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [savingId, setSavingId] = useState("");

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/employee/tasks?tab=${tab}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load tasks.");
      setTasks(Array.isArray(data.items) ? data.items : []);
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : "Unable to load tasks.");
    } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [tab]);

  async function updateTask(id: string, payload: Record<string, unknown>) {
    setSavingId(id); setMessage("");
    try {
      const res = await fetch(`/api/employee/tasks/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to update task.");
      await load();
    } catch (e: unknown) { setMessage(e instanceof Error ? e.message : "Unable to update task."); } finally { setSavingId(""); }
  }

  const counts = useMemo(() => ({
    today: tasks.filter((t) => t.taskDate === localDate() && t.status !== "COMPLETED").length,
  }), [tasks]);

  return <div style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">MY TASKS</span>
        <h1>All-Day Task Board</h1>
        <p>Tasks assigned by Super Admin / Office Admin. Update status, checklist and remarks here.</p>
      </div>
      <button className="ghost-btn" onClick={load} disabled={loading}><RefreshCw size={15} /> Refresh</button>
    </div>

    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {(["today","upcoming","overdue","completed","all"] as const).map((t) => (
        <button key={t} className={tab === t ? "primary-btn" : "ghost-btn"} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
      ))}
    </div>

    {message ? <div className="notice-panel"><b>Task update</b><p>{message}</p></div> : null}

    <div style={{ display: "grid", gap: 12 }}>
      {tasks.map((task) => (
        <section key={task._id} className="panel">
          <div className="panel-head">
            <div>
              <h3 style={{ marginBottom: 4 }}>{task.title}</h3>
              <p>{task.category || "General"} · {task.priority || "MEDIUM"} · {task.taskDate} · {task.allDay ? "All day" : `${task.startTime || ""} - ${task.endTime || ""}`}</p>
              {task.description ? <p style={{ marginTop: 6 }}>{task.description}</p> : null}
              <p style={{ marginTop: 6, fontSize: 12, color: "var(--muted)" }}>Assigned by: {task.assignedByName || "Admin"} {task.adminRemark ? `· Admin note: ${task.adminRemark}` : ""}</p>
            </div>
            <span className="date-chip">{task.status.replace("_", " ")}</span>
          </div>

          {Array.isArray(task.checklist) && task.checklist.length > 0 ? <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
            {task.checklist.map((item, idx) => (
              <label key={String(item._id || idx)} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={!!item.done} onChange={(e) => {
                  const next = task.checklist!.map((c, i) => i === idx ? { ...c, done: e.target.checked } : c);
                  updateTask(task._id, { checklist: next });
                }} />
                <span style={{ textDecoration: item.done ? "line-through" : "none" }}>{item.text}</span>
              </label>
            ))}
          </div> : null}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button className="ghost-btn" disabled={savingId === task._id} onClick={() => updateTask(task._id, { status: "IN_PROGRESS" })}><Clock3 size={14} /> Start / In Progress</button>
            <button className="primary-btn" disabled={savingId === task._id} onClick={() => updateTask(task._id, { status: "COMPLETED" })}><CheckCircle2 size={14} /> Mark Completed</button>
            <button className="ghost-btn" disabled={savingId === task._id} onClick={() => updateTask(task._id, { status: "ON_HOLD" })}><AlertTriangle size={14} /> Hold</button>
            <input
              placeholder="Add completion/progress remark"
              defaultValue={task.employeeRemark || ""}
              onBlur={(e) => { if (e.target.value !== (task.employeeRemark || "")) updateTask(task._id, { employeeRemark: e.target.value }); }}
              style={{ minWidth: 260, flex: 1 }}
            />
          </div>
        </section>
      ))}
      {!loading && !tasks.length && <div className="notice-panel"><b>No tasks found</b><p>There are no tasks in this view.</p></div>}
    </div>
  </div>;
}
