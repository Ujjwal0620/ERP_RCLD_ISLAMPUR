"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Building2, ChevronDown, ChevronRight, RefreshCw, Search, UserCircle2, Users } from "lucide-react";

type StudentRow = { id: string; name: string; stCode: string; mobile: string; course: string; status: string };
type ReferralRow = { id: string; name: string; status: string; phone: string; studentCount: number; students: StudentRow[] };
type EmployeeRow = { id: string; employeeId: string; name: string; department: string; designation: string; status: string; referralCount: number; studentCount: number; referrals: ReferralRow[]; directStudents: StudentRow[] };

export default function MarketingCrmClient() {
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [totals, setTotals] = useState({ marketingEmployees: 0, referrals: 0, referredStudents: 0, activeReferrals: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [openEmployees, setOpenEmployees] = useState<Record<string, boolean>>({});

  const load = async (q = "") => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/marketing/overview?${params.toString()}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; employees?: EmployeeRow[]; totals?: typeof totals };
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load marketing overview.");
      setEmployees(data.employees || []);
      setTotals(data.totals || { marketingEmployees: 0, referrals: 0, referredStudents: 0, activeReferrals: 0 });
      // auto-open first few
      const next: Record<string, boolean> = {};
      (data.employees || []).slice(0, 3).forEach((e) => { next[e.id] = true; });
      setOpenEmployees((prev) => Object.keys(prev).length ? prev : next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load marketing overview.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(""); }, []);

  // debounced query
  useEffect(() => {
    const t = setTimeout(() => { void load(query); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const visible = useMemo(() => employees, [employees]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Growth &amp; Enquiries</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">Marketing CRM</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">Relationship center showing how marketing employees, referrals, and referred students are connected.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/referrals" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Manage Referrals</Link>
          <button type="button" onClick={() => void load(query)} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-2 text-slate-500"><UserCircle2 className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Marketing Employees</span></div><div className="mt-2 text-2xl font-semibold text-slate-900">{totals.marketingEmployees}</div></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-2 text-blue-600"><Building2 className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Referrals</span></div><div className="mt-2 text-2xl font-semibold text-slate-900">{totals.referrals}</div><div className="mt-1 text-xs text-slate-500">{totals.activeReferrals} active</div></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-2 text-emerald-600"><Users className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Referred Students</span></div><div className="mt-2 text-2xl font-semibold text-slate-900">{totals.referredStudents}</div></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-xs font-medium uppercase tracking-wide text-slate-500">Pipeline</div><div className="mt-2 text-sm text-slate-700">Employee → Referral → Students</div><div className="mt-1 text-xs text-slate-500">Aggregated server-side (fast).</div></div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search employee, referral, student, code, phone..." className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm" />
        </div>
      </div>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <div className="space-y-4">
        {loading ? <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">Loading marketing overview...</div>
        : visible.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">No marketing/referral data found yet. Add referrals and link them to students from the registration/edit form.</div>
        : visible.map((emp) => {
          const open = !!openEmployees[emp.id];
          return (
            <div key={emp.id} className="rounded-2xl border border-slate-200 bg-white">
              <button type="button" onClick={() => setOpenEmployees((p) => ({ ...p, [emp.id]: !p[emp.id] }))} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left">
                <div className="flex items-center gap-3">
                  {open ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                  <div>
                    <div className="font-semibold text-slate-900">{emp.name || "Unnamed employee"}{emp.employeeId ? <span className="ml-2 text-xs font-normal text-slate-500">({emp.employeeId})</span> : null}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{[emp.designation, emp.department].filter(Boolean).join(" • ") || "Marketing employee"}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">{emp.referralCount} referrals</span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">{emp.studentCount} students</span>
                </div>
              </button>
              {open ? (
                <div className="border-t border-slate-100 px-5 py-4">
                  {emp.referrals.length === 0 && emp.directStudents.length === 0 ? <div className="text-sm text-slate-500">No referrals/students linked to this employee.</div> : null}
                  <div className="space-y-4">
                    {emp.referrals.map((ref) => (
                      <div key={ref.id} className="rounded-xl border border-slate-200">
                        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
                          <div>
                            <div className="font-medium text-slate-900">{ref.name}</div>
                            <div className="text-xs text-slate-500">{ref.phone ? `Phone: ${ref.phone} • ` : ""}Status: {ref.status}</div>
                          </div>
                          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200">{ref.studentCount} students</span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="min-w-full text-left text-sm">
                            <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2">Student</th><th className="px-4 py-2">Code</th><th className="px-4 py-2">Course</th><th className="px-4 py-2">Mobile</th><th className="px-4 py-2">Status</th></tr></thead>
                            <tbody>
                              {ref.students.length === 0 ? <tr><td colSpan={5} className="px-4 py-3 text-slate-500">No linked students.</td></tr> : ref.students.map((s) => (
                                <tr key={s.id} className="border-t border-slate-100">
                                  <td className="px-4 py-2"><Link href={`/dashboard/students/${s.id}`} className="font-medium text-blue-700 hover:underline">{s.name || "Unnamed student"}</Link></td>
                                  <td className="px-4 py-2 text-slate-700">{s.stCode || "—"}</td>
                                  <td className="px-4 py-2 text-slate-700">{s.course || "—"}</td>
                                  <td className="px-4 py-2 text-slate-700">{s.mobile || "—"}</td>
                                  <td className="px-4 py-2 text-slate-700">{s.status || "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                    {emp.directStudents.length > 0 ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                        <div className="mb-2 text-sm font-medium text-amber-900">Directly tagged students (no referral record)</div>
                        <div className="flex flex-wrap gap-2">
                          {emp.directStudents.map((s) => <Link key={s.id} href={`/dashboard/students/${s.id}`} className="rounded-full bg-white px-3 py-1 text-xs text-slate-700 ring-1 ring-amber-200 hover:bg-amber-50">{s.name || s.stCode || s.id}</Link>)}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
