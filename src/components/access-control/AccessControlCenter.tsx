"use client";
import { useEffect, useMemo, useState } from "react";

type Account = {
  employeeMongoId: string;
  employeeId: string;
  fullName: string;
  department: string;
  designation: string;
  employeeStatus: string;
  email: string;
  mobile: string;
  account: null | {
    userId: string; email: string; role: "SUPER_ADMIN"|"OFFICE_ADMIN"|"EMPLOYEE"; status: string; isActive: boolean;
    lastLoginAt: string | null; mustChangePassword: boolean; permissionOverrides: { allow: string[]; deny: string[] };
  };
};

type AdminAccount = { userId: string; name: string; email: string; role: string; status: string; isActive: boolean; lastLoginAt: string | null; mustChangePassword: boolean; permissionOverrides: { allow: string[]; deny: string[] } };

const PERMISSION_GROUPS: { label: string; items: { key: string; label: string }[] }[] = [
  { label: "Dashboard & Reports", items: [
    { key: "dashboard.view", label: "View dashboard" },
    { key: "reports.daily", label: "Daily reports" },
    { key: "reports.synoptic", label: "Synoptic report" },
  ]},
  { label: "Students & Admissions", items: [
    { key: "students.view", label: "View students" }, { key: "students.create", label: "Create/register" }, { key: "students.edit", label: "Edit" }, { key: "students.delete", label: "Delete" }, { key: "students.export", label: "Export" }, { key: "students.import", label: "Bulk import" },
  ]},
  { label: "Batches & Academics", items: [
    { key: "batches.view_all", label: "View all batches" }, { key: "batches.view_assigned", label: "View assigned batches" }, { key: "batches.create", label: "Create" }, { key: "batches.edit", label: "Edit" }, { key: "batches.delete", label: "Delete" }, { key: "batches.attendance", label: "Batch attendance" }, { key: "batches.progress", label: "Content progress" }, { key: "academics.view", label: "View academics" }, { key: "academics.manage", label: "Manage academics" },
  ]},
  { label: "Fees & Finance", items: [
    { key: "fees.view", label: "View fees" }, { key: "fees.collect", label: "Collect" }, { key: "fees.edit", label: "Edit" }, { key: "fees.delete", label: "Delete" }, { key: "fees.export", label: "Export/payment list" },
  ]},
  { label: "Marketing & Dropouts", items: [
    { key: "marketing.view", label: "Marketing view" }, { key: "marketing.manage", label: "Marketing manage" }, { key: "referrals.view", label: "Referrals view" }, { key: "referrals.manage", label: "Referrals manage" }, { key: "dropouts.view", label: "Dropouts view" }, { key: "dropouts.manage", label: "Dropouts manage" },
  ]},
  { label: "Employees & Payroll", items: [
    { key: "employees.view", label: "View employees" }, { key: "employees.manage", label: "Manage employees/payroll" }, { key: "payroll.view", label: "View payroll" }, { key: "payroll.manage", label: "Manage payroll" },
  ]},
  { label: "Attendance & Tasks", items: [
    { key: "attendance.view_own", label: "Own attendance view" }, { key: "attendance.mark_own", label: "Self check-in/out" }, { key: "attendance.manage_all", label: "Manage all attendance" }, { key: "tasks.view_own", label: "Own tasks view" }, { key: "tasks.update_own", label: "Own tasks update" }, { key: "tasks.assign_all", label: "Assign tasks" }, { key: "tasks.manage_all", label: "Manage all tasks" },
  ]},
  { label: "Other Modules", items: [
    { key: "icards.view", label: "ID cards view" }, { key: "icards.manage", label: "ID cards manage" }, { key: "photos.manage", label: "Photo manager" }, { key: "voice.use", label: "Hey ERP voice" },
  ]},
];

const EMPLOYEE_DEFAULTS = ["dashboard.view","batches.view_assigned","batches.attendance","batches.progress","attendance.view_own","attendance.mark_own","tasks.view_own","tasks.update_own"];

function fmt(v?: string | null) { if (!v) return "—"; const d = new Date(v); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }); }

export default function AccessControlCenter() {
  const [tab, setTab] = useState<"accounts"|"policy"|"audit">("accounts");
  const [items, setItems] = useState<Account[]>([]);
  const [adminAccounts, setAdminAccounts] = useState<AdminAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");

  const [createFor, setCreateFor] = useState<Account | null>(null);
  const [createRole, setCreateRole] = useState<"OFFICE_ADMIN"|"EMPLOYEE">("EMPLOYEE");
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [mustChange, setMustChange] = useState(false);

  const [editAccount, setEditAccount] = useState<Account | null>(null);
  const [allow, setAllow] = useState<string[]>([]);
  const [deny, setDeny] = useState<string[]>([]);

  const [policy, setPolicy] = useState<{ officeAdminPermissions: string[]; employeeDefaultPermissions: string[]; departmentPresets: Record<string,string[]> } | null>(null);
  const [audit, setAudit] = useState<Array<Record<string, unknown>>>([]);

  async function load() {
    setLoading(true); setMsg("");
    try {
      const res = await fetch("/api/access-control/users", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load access control.");
      setItems(data.items || []);
      setAdminAccounts(data.adminAccounts || []);
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : "Unable to load."); } finally { setLoading(false); }
  }
  async function loadPolicy() {
    const res = await fetch("/api/access-control/policy", { cache: "no-store" });
    const data = await res.json();
    if (res.ok) setPolicy(data.policy);
  }
  async function loadAudit() {
    const res = await fetch("/api/access-control/audit?limit=100", { cache: "no-store" });
    const data = await res.json();
    if (res.ok) setAudit(data.items || []);
  }
  useEffect(() => { load(); }, []);
  useEffect(() => { if (tab === "policy") loadPolicy(); if (tab === "audit") loadAudit(); }, [tab]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => [i.fullName, i.employeeId, i.department, i.designation, i.email, i.mobile, i.account?.role || "", i.account?.email || ""].join(" ").toLowerCase().includes(q));
  }, [items, query]);

  async function createLogin() {
    if (!createFor) return;
    setMsg("");
    const res = await fetch("/api/access-control/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employeeId: createFor.employeeMongoId, role: createRole, email: createEmail || createFor.email, password: createPassword, mustChangePassword: mustChange }) });
    const data = await res.json();
    if (!res.ok) { setMsg(data.error || "Unable to create login."); return; }
    setMsg(`Login created for ${createFor.fullName}.`);
    setCreateFor(null); setCreatePassword(""); setCreateEmail(""); setMustChange(false); setCreateRole("EMPLOYEE");
    await load();
  }

  async function patchUser(userId: string, payload: Record<string, unknown>) {
    setMsg("");
    const res = await fetch(`/api/access-control/users/${userId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) { setMsg(data.error || "Update failed."); return false; }
    await load();
    return true;
  }

  async function saveOverrides() {
    if (!editAccount?.account) return;
    const ok = await patchUser(editAccount.account.userId, { permissionOverrides: { allow, deny } });
    if (ok) { setMsg(`Permissions updated for ${editAccount.fullName}.`); setEditAccount(null); }
  }

  async function savePolicy() {
    if (!policy) return;
    const res = await fetch("/api/access-control/policy", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(policy) });
    const data = await res.json();
    if (!res.ok) { setMsg(data.error || "Unable to save policy."); return; }
    setMsg("Role permission policy saved.");
    loadPolicy();
  }

  function toggle(list: string[], key: string) { return list.includes(key) ? list.filter((x) => x !== key) : [...list, key]; }

  return <div style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">SUPER ADMIN ONLY</span>
        <h1>Access Control Center</h1>
        <p>Manage employee logins, roles, granular permissions, and security audit. Office Admin gets full operational access (except this panel).</p>
      </div>
    </div>

    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {(["accounts","policy","audit"] as const).map((t) => <button key={t} className={tab===t?"primary-btn":"ghost-btn"} onClick={() => setTab(t)}>{t === "accounts" ? "Employee Logins & Accounts" : t === "policy" ? "Role Permission Matrix" : "Security & Access Audit Log"}</button>)}
    </div>

    {msg ? <div className="notice-panel"><b>Access Control</b><p>{msg}</p></div> : null}

    {tab === "accounts" && <>
      <section className="panel">
        <div className="panel-head"><div><h3>Admin / Office Accounts</h3><p>Existing admin logins (Super Admin accounts are protected).</p></div></div>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last Login</th><th>Actions</th></tr></thead><tbody>
          {adminAccounts.map((a) => <tr key={a.userId}>
            <td><b>{a.name}</b></td><td>{a.email}</td><td>{a.role}</td><td>{a.isActive ? "Active" : "Suspended"}</td><td>{fmt(a.lastLoginAt)}</td>
            <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {a.role !== "SUPER_ADMIN" && <>
                <button className="ghost-btn" onClick={() => patchUser(String(a.userId), { isActive: !a.isActive })}>{a.isActive ? "Suspend" : "Activate"}</button>
                <button className="ghost-btn" onClick={() => { const p = prompt("New password (min 8 chars):"); if (p && p.length >= 8) patchUser(String(a.userId), { resetPassword: p, mustChangePassword: true }); }}>Reset Password</button>
              </>}
              {a.role === "SUPER_ADMIN" && <span style={{ color: "var(--muted)", fontSize: 12 }}>Protected</span>}
            </td>
          </tr>)}
          {!adminAccounts.length && <tr><td colSpan={6} style={{ padding: 16, color: "var(--muted)" }}>No admin accounts found.</td></tr>}
        </tbody></table></div>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>Employee Logins & Accounts</h3><p>Create/manage login access for employees. Existing employee data is untouched.</p></div><input placeholder="Search employee..." value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Employee</th><th>Dept / Designation</th><th>Login Status</th><th>Role</th><th>Last Login</th><th>Actions</th></tr></thead><tbody>
          {filtered.map((item) => <tr key={item.employeeMongoId}>
            <td><b>{item.fullName}</b><div style={{ fontSize: 12, color: "var(--muted)" }}>{item.employeeId} · {item.email || item.mobile || "No contact"}</div></td>
            <td>{item.department || "—"}<div style={{ fontSize: 12, color: "var(--muted)" }}>{item.designation || "—"}</div></td>
            <td>{item.account ? (item.account.isActive ? <span style={{ color: "#027a48" }}>Active</span> : <span style={{ color: "#b42318" }}>Suspended</span>) : <span style={{ color: "#b54708" }}>No Login</span>}</td>
            <td>{item.account?.role || "—"}</td>
            <td>{fmt(item.account?.lastLoginAt)}</td>
            <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {!item.account && <button className="primary-btn" onClick={() => { setCreateFor(item); setCreateEmail(item.email || ""); }}>Create Login</button>}
              {item.account && <>
                <button className="ghost-btn" onClick={() => patchUser(String(item.account!.userId), { role: item.account!.role === "OFFICE_ADMIN" ? "EMPLOYEE" : "OFFICE_ADMIN" })}>Make {item.account.role === "OFFICE_ADMIN" ? "Employee" : "Office Admin"}</button>
                <button className="ghost-btn" onClick={() => { setEditAccount(item); setAllow(item.account?.permissionOverrides?.allow || []); setDeny(item.account?.permissionOverrides?.deny || []); }}>Permissions</button>
                <button className="ghost-btn" onClick={() => { const mobile = String(item.mobile || "").replace(/[^\d]/g, "").slice(-10); if (mobile.length < 8) { setMsg("No valid mobile number found for this employee. Add mobile in employee record or set a manual password."); return; } if (confirm(`Reset password for ${item.fullName} to mobile number (${mobile})?`)) patchUser(String(item.account!.userId), { resetPassword: mobile, mustChangePassword: false }); }}>Reset to Mobile</button>
                <button className="ghost-btn" onClick={() => { const p = prompt(`New password for ${item.fullName} (min 8 chars). For employees you can set their mobile number.`); if (p && p.length >= 8) patchUser(String(item.account!.userId), { resetPassword: p, mustChangePassword: false }); }}>Reset Password</button>
                <button className="ghost-btn" onClick={() => patchUser(String(item.account!.userId), { isActive: !item.account!.isActive })}>{item.account.isActive ? "Suspend" : "Activate"}</button>
              </>}
            </td>
          </tr>)}
          {!loading && !filtered.length && <tr><td colSpan={6} style={{ padding: 16, color: "var(--muted)" }}>No employees found.</td></tr>}
        </tbody></table></div>
      </section>
    </>}

    {tab === "policy" && <section className="panel">
      <div className="panel-head"><div><h3>Role Permission Matrix</h3><p>Defaults applied to employee logins. Office Admin keeps full operational access (Access Control remains Super Admin only). Per-employee overrides can be set in Accounts tab.</p></div><button className="primary-btn" onClick={savePolicy}>Save Policy</button></div>
      {!policy ? <p>Loading policy...</p> : <div style={{ display: "grid", gap: 16 }}>
        <div className="notice-panel"><b>Office Admin</b><p>Office Admin has all operational ERP permissions by design (students, batches, fees, imports/exports, reports, employees, attendance, task assignment, I-cards, voice, etc.). Access Control management remains Super Admin only.</p></div>
        <div>
          <h4>Employee Default Permissions</h4>
          <p style={{ color: "var(--muted)", marginBottom: 8 }}>These apply to EMPLOYEE role unless overridden per employee.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <button className="ghost-btn" onClick={() => setPolicy({ ...policy, employeeDefaultPermissions: EMPLOYEE_DEFAULTS })}>Faculty Default</button>
            <button className="ghost-btn" onClick={() => setPolicy({ ...policy, employeeDefaultPermissions: ["dashboard.view","attendance.view_own","attendance.mark_own","tasks.view_own","tasks.update_own","marketing.view","marketing.manage","referrals.view","referrals.manage","students.view"] })}>Marketing Preset</button>
            <button className="ghost-btn" onClick={() => setPolicy({ ...policy, employeeDefaultPermissions: ["dashboard.view","attendance.view_own","attendance.mark_own","tasks.view_own","tasks.update_own","students.view","students.create","students.edit","fees.view","fees.collect","reports.daily"] })}>Back Office Preset</button>
          </div>
          {PERMISSION_GROUPS.map((group) => <div key={group.label} style={{ marginBottom: 12 }}>
            <b>{group.label}</b>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 6, marginTop: 6 }}>
              {group.items.map((perm) => <label key={perm.key} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={policy.employeeDefaultPermissions.includes(perm.key)} onChange={() => setPolicy({ ...policy, employeeDefaultPermissions: toggle(policy.employeeDefaultPermissions, perm.key) })} />
                <span>{perm.label}</span>
              </label>)}
            </div>
          </div>)}
        </div>
      </div>}
    </section>}

    {tab === "audit" && <section className="panel">
      <div className="panel-head"><div><h3>Security & Access Audit Log</h3><p>Recent access-control changes (IST).</p></div><button className="ghost-btn" onClick={loadAudit}>Refresh</button></div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Summary</th></tr></thead><tbody>
        {audit.map((a) => <tr key={String(a.id)}><td>{fmt(String(a.createdAt || ""))}</td><td>{String(a.actorName || "—")}<div style={{ fontSize: 12, color: "var(--muted)" }}>{String(a.actorRole || "")}</div></td><td>{String(a.action || "")}</td><td>{String(a.summary || "")}</td></tr>)}
        {!audit.length && <tr><td colSpan={4} style={{ padding: 16, color: "var(--muted)" }}>No access-control audit entries yet.</td></tr>}
      </tbody></table></div>
    </section>}

    {createFor && <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.35)", display: "grid", placeItems: "center", zIndex: 50 }}>
      <div className="panel" style={{ width: "min(560px,92vw)" }}>
        <div className="panel-head"><div><h3>Create Login: {createFor.fullName}</h3><p>{createFor.employeeId} · {createFor.department || "—"} · {createFor.designation || "—"}</p></div></div>
        <div style={{ display: "grid", gap: 10 }}>
          <label>Role<select value={createRole} onChange={(e) => { const v=e.target.value; if(v==="EMPLOYEE"||v==="OFFICE_ADMIN") setCreateRole(v); }}><option value="EMPLOYEE">Employee</option><option value="OFFICE_ADMIN">Office Admin</option></select></label>
          <label>Email (optional for employee login)<input value={createEmail} onChange={(e) => setCreateEmail(e.target.value)} placeholder="employee@email.com (optional)" /></label>
          {createRole === "EMPLOYEE" ? (
            <div className="notice-panel"><b>Employee login credentials</b><p>Login ID: <b>{createFor.employeeId || "Employee ID"}</b><br/>Default password: <b>Registered mobile number</b> ({createFor.mobile || "no mobile found on employee record"}). You can set a manual password below only if needed.</p></div>
          ) : null}
          <label>{createRole === "EMPLOYEE" ? "Manual Password (optional, min 8 chars)" : "Initial Password (min 8 chars)"}<input type="text" value={createPassword} onChange={(e) => setCreatePassword(e.target.value)} placeholder={createRole === "EMPLOYEE" ? "Leave blank to use mobile number as password" : "Set initial password"} /></label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={mustChange} onChange={(e) => setMustChange(e.target.checked)} /> Force password change on first login</label>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button className="ghost-btn" onClick={() => setCreateFor(null)}>Cancel</button>
            <button className="primary-btn" onClick={createLogin} disabled={createRole === "OFFICE_ADMIN" ? createPassword.length < 8 : (createPassword.length > 0 && createPassword.length < 8)}>Create Login</button>
          </div>
        </div>
      </div>
    </div>}

    {editAccount && editAccount.account && <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.35)", display: "grid", placeItems: "center", zIndex: 50 }}>
      <div className="panel" style={{ width: "min(860px,96vw)", maxHeight: "88vh", overflow: "auto" }}>
        <div className="panel-head"><div><h3>Customize Permissions: {editAccount.fullName}</h3><p>Role: {editAccount.account.role}. Deny overrides allow; Super Admin-only access control cannot be granted to non-super-admin.</p></div></div>
        <div style={{ display: "grid", gap: 14 }}>
          {PERMISSION_GROUPS.map((group) => <div key={group.label}>
            <b>{group.label}</b>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 6, marginTop: 6 }}>
              {group.items.map((perm) => {
                const allowed = allow.includes(perm.key);
                const denied = deny.includes(perm.key);
                return <div key={perm.key} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "8px 10px", display: "grid", gap: 6 }}>
                  <span style={{ fontSize: 13 }}>{perm.label}</span>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <label style={{ fontSize: 12, display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={allowed} onChange={() => { setAllow(toggle(allow, perm.key)); if (!allowed) setDeny(deny.filter((x)=>x!==perm.key)); }} /> Allow</label>
                    <label style={{ fontSize: 12, display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={denied} onChange={() => { setDeny(toggle(deny, perm.key)); if (!denied) setAllow(allow.filter((x)=>x!==perm.key)); }} /> Deny</label>
                    {!allowed && !denied && <span style={{ fontSize: 11, color: "var(--muted)" }}>Role default</span>}
                  </div>
                </div>;
              })}
            </div>
          </div>)}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button className="ghost-btn" onClick={() => setEditAccount(null)}>Cancel</button>
            <button className="primary-btn" onClick={saveOverrides}>Save Permissions</button>
          </div>
        </div>
      </div>
    </div>}
  </div>;
}
