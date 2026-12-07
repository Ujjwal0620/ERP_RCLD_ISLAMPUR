"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { EmployeeConfigData } from "./employee-types";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved?: (config: EmployeeConfigData) => void;
};

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100";
const areaCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100";

function linesToList(value: string): string[] {
  return value
    .split(/\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function EmployeeConfigModal({ open, onClose, onSaved }: Props) {
  const [prefix, setPrefix] = useState("EMP");
  const [departments, setDepartments] = useState("");
  const [designations, setDesignations] = useState("");
  const [allowanceHeads, setAllowanceHeads] = useState("");
  const [deductionHeads, setDeductionHeads] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError("");
    fetch("/api/employees/config")
      .then((response) => response.json())
      .then((data: { config?: EmployeeConfigData; error?: string }) => {
        if (data.error) throw new Error(data.error);
        const config = data.config;
        if (!config) return;
        setPrefix(String(config.employeeIdPrefix || "EMP"));
        setDepartments((config.departments || []).join("\n"));
        setDesignations((config.designations || []).join("\n"));
        setAllowanceHeads((config.allowanceHeads || []).join("\n"));
        setDeductionHeads((config.deductionHeads || []).join("\n"));
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Unable to load settings."))
      .finally(() => setLoading(false));
  }, [open]);

  async function save() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/employees/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeIdPrefix: prefix,
          departments: linesToList(departments),
          designations: linesToList(designations),
          allowanceHeads: linesToList(allowanceHeads),
          deductionHeads: linesToList(deductionHeads),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; config?: EmployeeConfigData; error?: string };
      if (!response.ok || !data.config) throw new Error(data.error || "Unable to save settings.");
      onSaved?.(data.config);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save settings.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 sm:p-8">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Manage Roles &amp; Departments</h2>
            <p className="text-sm text-slate-500">
              These lists power the employee form, filters and salary heads. Enter one item per line.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close settings">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {error ? <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}
          {loading ? <p className="text-sm text-slate-500">Loading settings…</p> : null}
          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Employee ID Prefix
              <input className={inputCls} value={prefix} onChange={(event) => setPrefix(event.target.value.toUpperCase())} placeholder="EMP" />
              <span className="text-xs font-normal text-slate-500">Example: EMP → EMP/2026/0001</span>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Departments
              <textarea className={areaCls} rows={5} value={departments} onChange={(event) => setDepartments(event.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Designations
              <textarea className={areaCls} rows={5} value={designations} onChange={(event) => setDesignations(event.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Allowance Heads
              <textarea className={areaCls} rows={5} value={allowanceHeads} onChange={(event) => setAllowanceHeads(event.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Deduction Heads
              <textarea className={areaCls} rows={5} value={deductionHeads} onChange={(event) => setDeductionHeads(event.target.value)} />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-4">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || loading}
            className="rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
