"use client";
import { useEffect, useMemo, useState } from "react";

type Employee = { id: string; employeeId: string; name: string; department: string; designation: string; status: string };
type Task = { _id: string; title: string; description?: string; category?: string; priority: string; status: string; taskDate: string; allDay?: boolean; startTime?: string; endTime?: string; assignedToName?: string; assignedToEmployeeCode?: string; assignedByName?: string; employeeRemark?: string; adminRemark?: string };

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function EmployeeTaskCommandCenter() {
  const [date, setDate] = useState(today());
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [matrix, setMatrix] = useState<Array<Record<string, unknown>>>([]);
  const [summary, setSummary] = useState<Record<string, number>>({ total: 0, completed: 0, inProgress: 0, pending: 0, onHold: 0 });

  const [form, setForm] = useState({
    title: "", description: "", category: "General", priority: "MEDIUM" as "LOW"|"MEDIUM"|"HIGH"|"URGENT",
    assignmentScope: "INDIVIDUAL" as "INDIVIDUAL"|"DEPARTMENT"|"ALL_EMPLOYEES",
    employeeIds: [] as string[], department: "", taskDate: today(), allDay: true, startTime: "", endTime: "",
    recurrence: "NONE" as "NONE"|"DAILY"|"WEEKLY"|"MONTHLY", checklistText: "", adminRemark: "",
  });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/employee-tasks?date=${encodeURIComponent(date)}&status=${encodeURIComponent(statusFilter)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load tasks.");
      setEmployees(data.employees || []);
      setTasks(data.tasks || []);
      setMatrix(data.matrix || []);
      setSummary(data.summary || {});
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : "Unable to load."); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [date, statusFilter]);

  const departments = useMemo(() => [...new Set(employees.map((e) => e.department).filter(Boolean))].sort(), [employees]);

  async function assign(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setMsg("");
    try {
      const checklist = form.checklistText.split("\n").map((s) => s.trim()).filter(Boolean);
      const res = await fetch("/api/admin/employee-tasks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, checklist }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to assign task.");
      setMsg(`Task assigned to ${data.created} employee(s).`);
      setForm((f) => ({ ...f, title: "", description: "", checklistText: "", adminRemark: "", employeeIds: [] }));
      await load();
    } catch (err: unknown) { setMsg(err instanceof Error ? err.message : "Unable to assign task."); }
    finally { setSaving(false); }
  }

  async function patchTask(id: string, payload: Record<string, unknown>) {
    const res = await fetch(`/api/admin/employee-tasks/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) { setMsg(data.error || "Update failed."); return; }
    await load();
  }
  async function deleteTask(id: string) {
    if (!confirm("Delete this task? This removes it from the active task board.")) return;
    const res = await fetch(`/api/admin/employee-tasks/${id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error || "Delete failed."); return; }
    await load();
  }

  function toggleEmployee(id: string) {
    setForm((f) => ({ ...f, employeeIds: f.employeeIds.includes(id) ? f.employeeIds.filter((x) => x !== id) : [...f.employeeIds, id] }));
  }

  return <div style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">OPERATIONS / TASK COMMAND</span>
        <h1>Employee Task Assignment</h1>
        <p>Assign all-day or timed tasks to one, many, department, or all employees. Monitor completion by employee and date.</p>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="COMPLETED">Completed</option>
          <option value="ON_HOLD">On Hold</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <button className="ghost-btn" onClick={load} disabled={loading}>Refresh</button>
      </div>
    </div>

    <div className="metric-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
      <div className="metric-card"><span>Total</span><strong>{summary.total || 0}</strong></div>
      <div className="metric-card"><span>Completed</span><strong>{summary.completed || 0}</strong></div>
      <div className="metric-card"><span>In Progress</span><strong>{summary.inProgress || 0}</strong></div>
      <div className="metric-card"><span>Pending</span><strong>{summary.pending || 0}</strong></div>
      <div className="metric-card"><span>On Hold</span><strong>{summary.onHold || 0}</strong></div>
    </div>

    {msg ? <div className="notice-panel"><b>Task Manager</b><p>{msg}</p></div> : null}

    <section className="panel">
      <div className="panel-head"><div><h3>Assign / Schedule Task</h3><p>All-day by default. Assign to individual, selected employees, department, or all employees.</p></div></div>
      <form onSubmit={assign} style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
          <label>Task title<input value={form.title} onChange={(e)=>setForm({...form,title:e.target.value})} required placeholder="e.g. Follow up pending admissions" /></label>
          <label>Category<input value={form.category} onChange={(e)=>setForm({...form,category:e.target.value})} placeholder="General / Admissions / Fees / Calling..." /></label>
          <label>Priority<select value={form.priority} onChange={(e)=>{ const v=e.target.value; if(v==="LOW"||v==="MEDIUM"||v==="HIGH"||v==="URGENT") setForm({...form,priority:v}); }}><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>URGENT</option></select></label>
          <label>Task date<input type="date" value={form.taskDate} onChange={(e)=>setForm({...form,taskDate:e.target.value})} required /></label>
          <label>Assignment scope<select value={form.assignmentScope} onChange={(e)=>{ const v=e.target.value; if(v==="INDIVIDUAL"||v==="DEPARTMENT"||v==="ALL_EMPLOYEES") setForm({...form,assignmentScope:v}); }}><option value="INDIVIDUAL">Selected employees</option><option value="DEPARTMENT">Whole department</option><option value="ALL_EMPLOYEES">All active employees</option></select></label>
          {form.assignmentScope === "DEPARTMENT" && <label>Department<select value={form.department} onChange={(e)=>setForm({...form,department:e.target.value})}><option value="">Select department</option>{departments.map((d)=><option key={d} value={d}>{d}</option>)}</select></label>}
          <label>Recurrence<select value={form.recurrence} onChange={(e)=>setForm({...form,recurrence:e.target.value as "NONE"|"DAILY"|"WEEKLY"|"MONTHLY"})}><option value="NONE">One-time</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></label>
          <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 24 }}><input type="checkbox" checked={form.allDay} onChange={(e)=>setForm({...form,allDay:e.target.checked})} /> All day task</label>
          {!form.allDay && <label>Start time<input type="time" value={form.startTime} onChange={(e)=>setForm({...form,startTime:e.target.value})} /></label>}
          {!form.allDay && <label>End time<input type="time" value={form.endTime} onChange={(e)=>setForm({...form,endTime:e.target.value})} /></label>}
        </div>
        <label>Description<textarea value={form.description} onChange={(e)=>setForm({...form,description:e.target.value})} rows={3} placeholder="Task details / instructions" /></label>
        <label>Checklist (one item per line)<textarea value={form.checklistText} onChange={(e)=>setForm({...form,checklistText:e.target.value})} rows={3} placeholder="Call pending students&#10;Update fee follow-up sheet" /></label>
        <label>Admin remark (optional)<input value={form.adminRemark} onChange={(e)=>setForm({...form,adminRemark:e.target.value})} placeholder="Visible to admin; also shown to employee as note" /></label>

        {form.assignmentScope === "INDIVIDUAL" && <div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", marginBottom: 8 }}>
            <b>Select employees ({form.employeeIds.length})</b>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="ghost-btn" onClick={() => setForm((f)=>({...f, employeeIds: employees.map((e)=>e.id)}))}>Select all</button>
              <button type="button" className="ghost-btn" onClick={() => setForm((f)=>({...f, employeeIds: []}))}>Clear</button>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 6, maxHeight: 220, overflow: "auto", padding: 6, border: "1px solid var(--line)", borderRadius: 10 }}>
            {employees.map((emp) => <label key={emp.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
              <input type="checkbox" checked={form.employeeIds.includes(emp.id)} onChange={() => toggleEmployee(emp.id)} />
              <span><b>{emp.name}</b> <span style={{ color: "var(--muted)" }}>({emp.employeeId || "—"} · {emp.department || "—"})</span></span>
            </label>)}
            {!employees.length && <span style={{ color: "var(--muted)" }}>No employees found.</span>}
          </div>
        </div>}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button className="primary-btn" type="submit" disabled={saving}>{saving ? "Assigning..." : "Assign Task"}</button>
        </div>
      </form>
    </section>

    <section className="panel">
      <div className="panel-head"><div><h3>Employee-wise Task Board ({date})</h3><p>See who has tasks, what is pending, and completion status.</p></div></div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Employee</th><th>Department</th><th>Total</th><th>Completed</th><th>In Progress</th><th>Pending</th><th>Tasks</th></tr></thead><tbody>
        {matrix.map((m) => <tr key={String(m.employeeMongoId)}>
          <td><b>{String(m.name || "")}</b><div style={{ fontSize: 12, color: "var(--muted)" }}>{String(m.employeeId || "")}</div></td>
          <td>{String(m.department || "—")}<div style={{ fontSize: 12, color: "var(--muted)" }}>{String(m.designation || "")}</div></td>
          <td>{Number(m.total || 0)}</td><td>{Number(m.completed || 0)}</td><td>{Number(m.inProgress || 0)}</td><td>{Number(m.pending || 0)}</td>
          <td style={{ minWidth: 280 }}>
            {(Array.isArray(m.tasks) ? (m.tasks as Array<Record<string, unknown>>) : []).map((t) => <div key={String(t.id)} style={{ fontSize: 12, marginBottom: 4, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ padding: "2px 6px", borderRadius: 999, background: t.status==="COMPLETED"?"#ecfdf3":t.status==="IN_PROGRESS"?"#eff8ff":"#fff7ed", color: t.status==="COMPLETED"?"#027a48":t.status==="IN_PROGRESS"?"#175cd3":"#b54708" }}>{String(t.status || "")}</span>
              <span>{String(t.title || "")}</span>
            </div>)}
            {!(Array.isArray(m.tasks) ? m.tasks.length : 0) && <span style={{ color: "var(--muted)", fontSize: 12 }}>No tasks for this date</span>}
          </td>
        </tr>)}
        {!matrix.length && <tr><td colSpan={7} style={{ padding: 16, color: "var(--muted)" }}>No employee task rows.</td></tr>}
      </tbody></table></div>
    </section>

    <section className="panel">
      <div className="panel-head"><div><h3>Task List ({date})</h3><p>Admin can update status/remark or remove an incorrect assignment.</p></div></div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Task</th><th>Assigned To</th><th>Priority</th><th>Status</th><th>Employee Remark</th><th>Actions</th></tr></thead><tbody>
        {tasks.map((t) => <tr key={t._id}>
          <td><b>{t.title}</b><div style={{ fontSize: 12, color: "var(--muted)" }}>{t.category || "General"} · {t.allDay ? "All day" : `${t.startTime || ""}-${t.endTime || ""}`} · {t.taskDate}</div>{t.description ? <div style={{ fontSize: 12, marginTop: 4 }}>{t.description}</div> : null}</td>
          <td>{t.assignedToName || "—"}<div style={{ fontSize: 12, color: "var(--muted)" }}>{t.assignedToEmployeeCode || ""}</div></td>
          <td>{t.priority}</td>
          <td>{t.status}</td>
          <td style={{ minWidth: 180 }}>{t.employeeRemark || "—"}{t.adminRemark ? <div style={{ fontSize: 12, color: "var(--muted)" }}>Admin: {t.adminRemark}</div> : null}</td>
          <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {t.status !== "COMPLETED" && <button className="ghost-btn" onClick={() => patchTask(t._id, { status: "COMPLETED" })}>Mark Done</button>}
            {t.status !== "PENDING" && <button className="ghost-btn" onClick={() => patchTask(t._id, { status: "PENDING" })}>Reopen</button>}
            <button className="ghost-btn" onClick={() => { const r = prompt("Admin remark:", t.adminRemark || ""); if (r !== null) patchTask(t._id, { adminRemark: r }); }}>Remark</button>
            <button className="ghost-btn" onClick={() => deleteTask(t._id)}>Delete</button>
          </td>
        </tr>)}
        {!tasks.length && <tr><td colSpan={6} style={{ padding: 16, color: "var(--muted)" }}>No tasks for this date/filter.</td></tr>}
      </tbody></table></div>
    </section>
  </div>;
}
