"use client";

import { useEffect, useMemo, useState } from "react";
import { Building2, Pencil, Plus, RefreshCw, Search, UserPlus, Users } from "lucide-react";

type Employee = { id: string; employeeId: string; fullName: string; department: string; designation: string; status: string };
type Referral = { id: string; name: string; marketingEmployeeId: string; marketingEmployeeName: string; phone: string; status: string; notes: string; studentCount: number };

type FormState = { id: string; name: string; marketingEmployeeId: string; phone: string; status: "Active" | "Inactive"; notes: string };

const emptyForm: FormState = { id: "", name: "", marketingEmployeeId: "", phone: "", status: "Active", notes: "" };

export default function ReferralDirectoryClient() {
  const [items, setItems] = useState<Referral[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [showForm, setShowForm] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/referrals", { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; items?: Referral[]; employees?: Employee[]; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load referrals.");
      setItems(data.items || []);
      setEmployees(data.employees || []);
    } catch (e) {
      setMessage({ type: "err", text: e instanceof Error ? e.message : "Failed to load referrals." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return [r.name, r.marketingEmployeeName, r.phone, r.notes].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [items, query, statusFilter]);

  const totals = useMemo(() => ({
    total: items.length,
    active: items.filter((r) => r.status === "Active").length,
    linkedStudents: items.reduce((sum, r) => sum + Number(r.studentCount || 0), 0),
  }), [items]);

  const startCreate = () => { setForm(emptyForm); setShowForm(true); setMessage(null); };
  const startEdit = (r: Referral) => { setForm({ id: r.id, name: r.name, marketingEmployeeId: r.marketingEmployeeId, phone: r.phone, status: (r.status === "Inactive" ? "Inactive" : "Active"), notes: r.notes }); setShowForm(true); setMessage(null); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const payload = { name: form.name, marketingEmployeeId: form.marketingEmployeeId, phone: form.phone, status: form.status, notes: form.notes };
      const res = await fetch(form.id ? `/api/referrals/${form.id}` : "/api/referrals", {
        method: form.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Unable to save referral.");
      setMessage({ type: "ok", text: form.id ? "Referral updated." : "Referral created." });
      setShowForm(false);
      setForm(emptyForm);
      await load();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Unable to save referral." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Growth &amp; Enquiries</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">Referral Directory</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">Maintain referral partners, link them to marketing employees, and track how many students came from each source.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <button type="button" onClick={startCreate} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800">
            <Plus className="h-4 w-4" /> Add Referral
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-2 text-slate-500"><Users className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Total Referrals</span></div><div className="mt-2 text-2xl font-semibold text-slate-900">{totals.total}</div></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-2 text-emerald-600"><UserPlus className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Active</span></div><div className="mt-2 text-2xl font-semibold text-slate-900">{totals.active}</div></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-2 text-blue-600"><Building2 className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Linked Students</span></div><div className="mt-2 text-2xl font-semibold text-slate-900">{totals.linkedStudents}</div></div>
      </div>

      {message ? <div className={`rounded-xl border px-4 py-3 text-sm ${message.type === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{message.text}</div> : null}

      {showForm ? (
        <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">{form.id ? "Edit Referral" : "Add Referral"}</h2>
            <button type="button" onClick={() => { setShowForm(false); setForm(emptyForm); }} className="text-sm text-slate-500 hover:text-slate-800">Cancel</button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">Referral name *</span><input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2" required /></label>
            <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">Marketing employee *</span>
              <select value={form.marketingEmployeeId} onChange={(e) => setForm((p) => ({ ...p, marketingEmployeeId: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2" required>
                <option value="">Select marketing employee</option>
                {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}{emp.employeeId ? ` (${emp.employeeId})` : ""}</option>)}
              </select>
            </label>
            <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">Phone</span><input value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">Status</span>
              <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value === "Inactive" ? "Inactive" : "Active" }))} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </label>
            <label className="block text-sm md:col-span-2"><span className="mb-1 block font-medium text-slate-700">Notes</span><textarea value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2" rows={3} /></label>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60">{saving ? "Saving..." : form.id ? "Update Referral" : "Create Referral"}</button>
          </div>
        </form>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search referral, marketing employee, phone..." className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="all">All statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2">Referral</th><th className="px-3 py-2">Marketing Employee</th><th className="px-3 py-2">Phone</th><th className="px-3 py-2">Students</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Action</th></tr>
            </thead>
            <tbody>
              {loading ? <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">Loading referrals...</td></tr>
              : filtered.length === 0 ? <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">No referrals found.</td></tr>
              : filtered.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 align-top">
                  <td className="px-3 py-3"><div className="font-medium text-slate-900">{r.name}</div>{r.notes ? <div className="mt-1 max-w-xs text-xs text-slate-500">{r.notes}</div> : null}</td>
                  <td className="px-3 py-3 text-slate-700">{r.marketingEmployeeName || <span className="text-slate-400">—</span>}</td>
                  <td className="px-3 py-3 text-slate-700">{r.phone || <span className="text-slate-400">—</span>}</td>
                  <td className="px-3 py-3 text-slate-700">{r.studentCount}</td>
                  <td className="px-3 py-3"><span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${r.status === "Active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{r.status}</span></td>
                  <td className="px-3 py-3"><button type="button" onClick={() => startEdit(r)} className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" /> Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
