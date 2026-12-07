"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BLOOD_GROUP_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  GENDER_OPTIONS,
  MARITAL_STATUS_OPTIONS,
  PAYMENT_MODE_OPTIONS,
  SALARY_STRUCTURE_OPTIONS,
  STATUS_OPTIONS,
  type EmployeeConfigData,
  type EmployeeFormState,
  emptyEmployeeForm,
} from "./employee-types";

type Props = {
  mode: "create" | "edit";
  employeeId?: string;
  initial?: Partial<EmployeeFormState>;
};

const STEPS = [
  "Basic & Personal",
  "Contact & Address",
  "Employment & Role",
  "Qualification & Experience",
  "Salary & Banking",
  "KYC & Documents",
  "Portal Access & Review",
] as const;

const inputCls = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100";
const labelCls = "flex flex-col gap-1.5 text-sm font-medium text-slate-700";
const sectionTitleCls = "text-base font-semibold text-slate-900";
const mutedCls = "text-sm text-slate-500";
const cardCls = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const btnPrimary = "inline-flex items-center justify-center rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60";
const btnSecondary = "inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60";
const btnDanger = "inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100";

function toDateInput(value: unknown): string {
  if (!value) return "";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function hydrateForm(initial?: Partial<EmployeeFormState>): EmployeeFormState {
  const base = emptyEmployeeForm();
  if (!initial) return base;
  return {
    ...base,
    ...initial,
    profilePhoto: { ...base.profilePhoto, ...(initial.profilePhoto ?? {}) },
    presentAddress: { ...base.presentAddress, ...(initial.presentAddress ?? {}) },
    permanentAddress: { ...base.permanentAddress, ...(initial.permanentAddress ?? {}) },
    emergencyContact: { ...base.emergencyContact, ...(initial.emergencyContact ?? {}) },
    bankDetails: { ...base.bankDetails, ...(initial.bankDetails ?? {}) },
    documents: {
      ...base.documents,
      ...(initial.documents ?? {}),
      aadhaarCopy: { ...base.documents.aadhaarCopy, ...(initial.documents?.aadhaarCopy ?? {}) },
      panCopy: { ...base.documents.panCopy, ...(initial.documents?.panCopy ?? {}) },
      resume: { ...base.documents.resume, ...(initial.documents?.resume ?? {}) },
      appointmentLetter: { ...base.documents.appointmentLetter, ...(initial.documents?.appointmentLetter ?? {}) },
      qualificationCertificates: Array.isArray(initial.documents?.qualificationCertificates) ? initial.documents!.qualificationCertificates! : [],
    },
    allowances: Array.isArray(initial.allowances) ? initial.allowances.map((a) => ({ head: String(a?.head ?? ""), amount: String(a?.amount ?? "") })) : [],
    deductions: Array.isArray(initial.deductions) ? initial.deductions.map((d) => ({ head: String(d?.head ?? ""), amount: String(d?.amount ?? "") })) : [],
    portalAccess: { ...base.portalAccess, ...(initial.portalAccess ?? {}), password: "" },
    dob: toDateInput(initial.dob),
    dateOfJoining: toDateInput(initial.dateOfJoining),
    relievingDate: toDateInput(initial.relievingDate),
    basicSalary: initial.basicSalary !== undefined && initial.basicSalary !== null ? String(initial.basicSalary) : "0",
    passingYear: initial.passingYear !== undefined && initial.passingYear !== null ? String(initial.passingYear) : "",
  };
}

function formatINR(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0);
}

async function uploadFile(file: File, purpose: string) {
  const body = new FormData();
  body.append("file", file);
  body.append("purpose", purpose);
  const res = await fetch("/api/employees/upload", { method: "POST", body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Upload failed.");
  return (data as { file: { url: string; publicId?: string; fileName?: string } }).file;
}

function makePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$!";
  let out = "";
  for (let i = 0; i < 12; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export default function EmployeeForm({ mode, employeeId, initial }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<EmployeeFormState>(() => hydrateForm(initial));
  const [config, setConfig] = useState<EmployeeConfigData>({
    employeeIdPrefix: "EMP",
    departments: ["Academics", "Admin", "Accounts", "IT"],
    designations: ["Faculty", "Counsellor", "Centre Head", "Accountant"],
    allowanceHeads: ["HRA", "Travel Allowance"],
    deductionHeads: ["PF", "Professional Tax"],
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string>("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    setForm(hydrateForm(initial));
  }, [initial]);

  useEffect(() => {
    fetch("/api/employees/config")
      .then((r) => r.json())
      .then((data) => {
        if (data?.config) {
          setConfig({
            employeeIdPrefix: String(data.config.employeeIdPrefix || "EMP"),
            departments: Array.isArray(data.config.departments) ? data.config.departments : [],
            designations: Array.isArray(data.config.designations) ? data.config.designations : [],
            allowanceHeads: Array.isArray(data.config.allowanceHeads) ? data.config.allowanceHeads : [],
            deductionHeads: Array.isArray(data.config.deductionHeads) ? data.config.deductionHeads : [],
          });
        }
      })
      .catch(() => {});
  }, []);

  const totals = useMemo(() => {
    const basic = Number(form.basicSalary || 0) || 0;
    const allowances = form.allowances.reduce((sum, row) => sum + (Number(row.amount || 0) || 0), 0);
    const deductions = form.deductions.reduce((sum, row) => sum + (Number(row.amount || 0) || 0), 0);
    return { basic, allowances, deductions, net: Math.max(0, basic + allowances - deductions) };
  }, [form.basicSalary, form.allowances, form.deductions]);

  function setField<K extends keyof EmployeeFormState>(key: K, value: EmployeeFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }
  function setNested<T extends "presentAddress" | "permanentAddress" | "emergencyContact" | "bankDetails" | "portalAccess">(key: T, field: string, value: unknown) {
    setForm((prev) => ({ ...prev, [key]: { ...(prev[key] as Record<string, unknown>), [field]: value } as EmployeeFormState[T] }));
  }

  useEffect(() => {
    if (form.permanentAddress.sameAsPresent) {
      setForm((prev) => ({
        ...prev,
        permanentAddress: { ...prev.permanentAddress, ...prev.presentAddress, sameAsPresent: true },
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.permanentAddress.sameAsPresent, form.presentAddress.street, form.presentAddress.city, form.presentAddress.state, form.presentAddress.pinCode]);

  async function handleFileUpload(file: File, target: string) {
    try {
      setUploading(target);
      setError("");
      const uploaded = await uploadFile(file, target.replace(/[^a-z0-9-]+/gi, "-").toLowerCase());
      if (target === "profilePhoto") {
        setField("profilePhoto", uploaded);
      } else if (target === "aadhaarCopy" || target === "panCopy" || target === "resume" || target === "appointmentLetter") {
        setForm((prev) => ({ ...prev, documents: { ...prev.documents, [target]: uploaded } }));
      } else if (target === "qualificationCertificates") {
        setForm((prev) => ({ ...prev, documents: { ...prev.documents, qualificationCertificates: [...prev.documents.qualificationCertificates, uploaded] } }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading("");
    }
  }

  function validateBeforeSave(): string | null {
    if (!form.fullName.trim()) return "Full name is required.";
    if (form.primaryMobile && !/^[6-9]\d{9}$/.test(form.primaryMobile)) return "Primary mobile must be a valid 10-digit Indian number.";
    if (form.alternateMobile && !/^[6-9]\d{9}$/.test(form.alternateMobile)) return "Alternate mobile must be a valid 10-digit Indian number.";
    if (form.emergencyContact.phone && !/^[6-9]\d{9}$/.test(form.emergencyContact.phone)) return "Emergency contact phone must be a valid 10-digit number.";
    if (form.presentAddress.pinCode && !/^\d{6}$/.test(form.presentAddress.pinCode)) return "Present PIN code must be 6 digits.";
    if (form.permanentAddress.pinCode && !/^\d{6}$/.test(form.permanentAddress.pinCode)) return "Permanent PIN code must be 6 digits.";
    if (form.aadhaarNumber && !/^\d{12}$/.test(form.aadhaarNumber)) return "Aadhaar must be 12 digits.";
    if (form.panNumber && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(form.panNumber.toUpperCase())) return "PAN format is invalid (example: ABCDE1234F).";
    if (form.bankDetails.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.bankDetails.ifscCode.toUpperCase())) return "IFSC format is invalid.";
    if (form.personalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.personalEmail)) return "Personal email is invalid.";
    if (form.portalAccess.enabled) {
      if (!form.portalAccess.loginEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.portalAccess.loginEmail)) return "A valid portal login email is required when portal access is enabled.";
      if (mode === "create" && !form.portalAccess.password) return "Set a portal password for new employee login (or disable portal access).";
    }
    return null;
  }

  async function handleSubmit() {
    const validationError = validateBeforeSave();
    if (validationError) { setError(validationError); return; }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const payload = {
        ...form,
        panNumber: form.panNumber.toUpperCase(),
        bankDetails: { ...form.bankDetails, ifscCode: form.bankDetails.ifscCode.toUpperCase() },
        basicSalary: Number(form.basicSalary || 0) || 0,
        passingYear: form.passingYear ? Number(form.passingYear) : null,
        allowances: form.allowances.filter((a) => a.head.trim() || Number(a.amount || 0) > 0).map((a) => ({ head: a.head.trim(), amount: Number(a.amount || 0) || 0 })),
        deductions: form.deductions.filter((d) => d.head.trim() || Number(d.amount || 0) > 0).map((d) => ({ head: d.head.trim(), amount: Number(d.amount || 0) || 0 })),
        assignedSkills: form.assignedSkills.split(",").map((s) => s.trim()).filter(Boolean),
        portalAccess: {
          enabled: form.portalAccess.enabled,
          loginEmail: form.portalAccess.loginEmail.trim().toLowerCase(),
          role: form.portalAccess.role.trim().toUpperCase() || "EMPLOYEE",
          ...(form.portalAccess.password ? { password: form.portalAccess.password } : {}),
        },
      };

      const url = mode === "create" ? "/api/employees" : `/api/employees/${encodeURIComponent(employeeId || "")}`;
      const method = mode === "create" ? "POST" : "PUT";
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error || "Unable to save employee.");

      const savedId = String((data as { id?: string; employee?: { id?: string } }).id || (data as { employee?: { id?: string } }).employee?.id || employeeId || "");
      setSuccess(mode === "create" ? "Employee created successfully." : "Employee updated successfully.");
      router.push(savedId ? `/dashboard/employees/${encodeURIComponent(savedId)}` : "/dashboard/employees");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save employee.");
    } finally {
      setSaving(false);
    }
  }

  const stepButtons = (
    <div className="flex flex-wrap gap-2">
      {STEPS.map((label, index) => (
        <button
          key={label}
          type="button"
          onClick={() => setStep(index)}
          className={`rounded-full px-3 py-2 text-xs font-semibold transition ${step === index ? "bg-sky-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
        >
          {index + 1}. {label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className={cardCls}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">Employee Master</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">{mode === "create" ? "Add Employee" : "Edit Employee"}</h1>
              <p className={mutedCls}>Fill only what you have now. Only Full Name is required; other fields can be completed later.</p>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
              <div><span className="font-semibold text-slate-800">Employee ID:</span> {form.employeeId || `Auto (${config.employeeIdPrefix}/YYYY/####)`}</div>
              <div><span className="font-semibold text-slate-800">Net Salary:</span> {formatINR(totals.net)}</div>
            </div>
          </div>
          {stepButtons}
        </div>
      </div>

      {error ? <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}
      {success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div> : null}

      {step === 0 && (
        <div className={cardCls}>
          <h2 className={sectionTitleCls}>1. Basic & Personal Details</h2>
          <p className={`mt-1 ${mutedCls}`}>Identity and personal information for the employee record.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <label className={labelCls}>Employee ID (optional)
              <input className={inputCls} value={form.employeeId} onChange={(e) => setField("employeeId", e.target.value.toUpperCase())} placeholder="Auto-generate if blank" />
            </label>
            <label className={labelCls}>Full Name *
              <input className={inputCls} value={form.fullName} onChange={(e) => setField("fullName", e.target.value)} placeholder="Employee full name" required />
            </label>
            <label className={labelCls}>Father / Spouse Name
              <input className={inputCls} value={form.fatherOrSpouseName} onChange={(e) => setField("fatherOrSpouseName", e.target.value)} />
            </label>
            <label className={labelCls}>Date of Birth
              <input type="date" className={inputCls} value={form.dob} onChange={(e) => setField("dob", e.target.value)} />
            </label>
            <label className={labelCls}>Gender
              <select className={inputCls} value={form.gender} onChange={(e) => setField("gender", e.target.value)}>
                <option value="">Select</option>
                {GENDER_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <label className={labelCls}>Blood Group
              <select className={inputCls} value={form.bloodGroup} onChange={(e) => setField("bloodGroup", e.target.value)}>
                <option value="">Select</option>
                {BLOOD_GROUP_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <label className={labelCls}>Marital Status
              <select className={inputCls} value={form.maritalStatus} onChange={(e) => setField("maritalStatus", e.target.value)}>
                <option value="">Select</option>
                {MARITAL_STATUS_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <div className="md:col-span-2 xl:col-span-2">
              <div className="text-sm font-medium text-slate-700">Profile Photo</div>
              <div className="mt-2 flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-lg font-bold text-slate-600">
                  {form.profilePhoto.url ? <img src={form.profilePhoto.url} alt="Profile" className="h-full w-full object-cover" /> : (form.fullName || "E").slice(0, 1).toUpperCase()}
                </div>
                <div className="space-y-2">
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFileUpload(f, "profilePhoto"); e.currentTarget.value = ""; }} className="block text-sm text-slate-600" />
                  <div className="flex flex-wrap gap-2">
                    <input className={`${inputCls} min-w-[260px]`} placeholder="Or paste photo URL" value={form.profilePhoto.url} onChange={(e) => setField("profilePhoto", { ...form.profilePhoto, url: e.target.value })} />
                    {form.profilePhoto.url ? <button type="button" className={btnSecondary} onClick={() => setField("profilePhoto", { url: "", publicId: "", fileName: "" })}>Remove</button> : null}
                  </div>
                  <p className="text-xs text-slate-500">{uploading === "profilePhoto" ? "Uploading photo..." : "JPG/PNG/WEBP, max 5 MB. Uploads to Cloudinary when configured."}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className={cardCls}>
          <h2 className={sectionTitleCls}>2. Contact & Address Details</h2>
          <p className={`mt-1 ${mutedCls}`}>Contact details for communication and emergency reference.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <label className={labelCls}>Primary Mobile
              <input className={inputCls} value={form.primaryMobile} onChange={(e) => setField("primaryMobile", e.target.value.replace(/\D+/g, "").slice(0, 10))} placeholder="10-digit mobile" />
            </label>
            <label className={labelCls}>Alternate Mobile
              <input className={inputCls} value={form.alternateMobile} onChange={(e) => setField("alternateMobile", e.target.value.replace(/\D+/g, "").slice(0, 10))} />
            </label>
            <label className={labelCls}>Personal Email
              <input className={inputCls} type="email" value={form.personalEmail} onChange={(e) => setField("personalEmail", e.target.value)} placeholder="name@example.com" />
            </label>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="font-semibold text-slate-900">Present Address</h3>
              <div className="mt-4 grid gap-4">
                <label className={labelCls}>Street / Address
                  <textarea className={inputCls} rows={3} value={form.presentAddress.street} onChange={(e) => setNested("presentAddress", "street", e.target.value)} />
                </label>
                <div className="grid gap-4 md:grid-cols-3">
                  <label className={labelCls}>City<input className={inputCls} value={form.presentAddress.city} onChange={(e) => setNested("presentAddress", "city", e.target.value)} /></label>
                  <label className={labelCls}>State<input className={inputCls} value={form.presentAddress.state} onChange={(e) => setNested("presentAddress", "state", e.target.value)} /></label>
                  <label className={labelCls}>PIN Code<input className={inputCls} value={form.presentAddress.pinCode} onChange={(e) => setNested("presentAddress", "pinCode", e.target.value.replace(/\D+/g, "").slice(0, 6))} /></label>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-slate-900">Permanent Address</h3>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={form.permanentAddress.sameAsPresent} onChange={(e) => setNested("permanentAddress", "sameAsPresent", e.target.checked)} />
                  Same as Present Address
                </label>
              </div>
              <div className="mt-4 grid gap-4">
                <label className={labelCls}>Street / Address
                  <textarea className={inputCls} rows={3} value={form.permanentAddress.street} onChange={(e) => setNested("permanentAddress", "street", e.target.value)} disabled={form.permanentAddress.sameAsPresent} />
                </label>
                <div className="grid gap-4 md:grid-cols-3">
                  <label className={labelCls}>City<input className={inputCls} value={form.permanentAddress.city} onChange={(e) => setNested("permanentAddress", "city", e.target.value)} disabled={form.permanentAddress.sameAsPresent} /></label>
                  <label className={labelCls}>State<input className={inputCls} value={form.permanentAddress.state} onChange={(e) => setNested("permanentAddress", "state", e.target.value)} disabled={form.permanentAddress.sameAsPresent} /></label>
                  <label className={labelCls}>PIN Code<input className={inputCls} value={form.permanentAddress.pinCode} onChange={(e) => setNested("permanentAddress", "pinCode", e.target.value.replace(/\D+/g, "").slice(0, 6))} disabled={form.permanentAddress.sameAsPresent} /></label>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 p-4">
            <h3 className="font-semibold text-slate-900">Emergency Contact</h3>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <label className={labelCls}>Name<input className={inputCls} value={form.emergencyContact.name} onChange={(e) => setNested("emergencyContact", "name", e.target.value)} /></label>
              <label className={labelCls}>Relation<input className={inputCls} value={form.emergencyContact.relation} onChange={(e) => setNested("emergencyContact", "relation", e.target.value)} /></label>
              <label className={labelCls}>Phone<input className={inputCls} value={form.emergencyContact.phone} onChange={(e) => setNested("emergencyContact", "phone", e.target.value.replace(/\D+/g, "").slice(0, 10))} /></label>
            </div>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className={cardCls}>
          <h2 className={sectionTitleCls}>3. Employment & Role Details</h2>
          <p className={`mt-1 ${mutedCls}`}>Role, department, and employment status for institute operations.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <label className={labelCls}>Date of Joining
              <input type="date" className={inputCls} value={form.dateOfJoining} onChange={(e) => setField("dateOfJoining", e.target.value)} />
            </label>
            <label className={labelCls}>Employment Type
              <select className={inputCls} value={form.employmentType} onChange={(e) => setField("employmentType", e.target.value)}>
                <option value="">Select</option>
                {EMPLOYMENT_TYPE_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <label className={labelCls}>Department
              <input className={inputCls} list="employee-departments" value={form.department} onChange={(e) => setField("department", e.target.value)} placeholder="Select or type" />
              <datalist id="employee-departments">{config.departments.map((d) => <option key={d} value={d} />)}</datalist>
            </label>
            <label className={labelCls}>Designation
              <input className={inputCls} list="employee-designations" value={form.designation} onChange={(e) => setField("designation", e.target.value)} placeholder="Select or type" />
              <datalist id="employee-designations">{config.designations.map((d) => <option key={d} value={d} />)}</datalist>
            </label>
            <label className={labelCls}>Shift Timings
              <input className={inputCls} value={form.shiftTimings} onChange={(e) => setField("shiftTimings", e.target.value)} placeholder="e.g. Morning / 10:00 AM - 6:00 PM" />
            </label>
            <label className={labelCls}>Reporting Manager
              <input className={inputCls} value={form.reportingManager} onChange={(e) => setField("reportingManager", e.target.value)} placeholder="Name or employee reference" />
            </label>
            <label className={labelCls}>Status
              <select className={inputCls} value={form.status} onChange={(e) => setField("status", e.target.value)}>
                {STATUS_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <label className={labelCls}>Relieving Date (if applicable)
              <input type="date" className={inputCls} value={form.relievingDate} onChange={(e) => setField("relievingDate", e.target.value)} />
            </label>
            <label className={`${labelCls} md:col-span-2 xl:col-span-3`}>Assigned Skills / Subjects
              <input className={inputCls} value={form.assignedSkills} onChange={(e) => setField("assignedSkills", e.target.value)} placeholder="Comma separated, e.g. Tally, Basic Computer, Spoken English" />
            </label>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className={cardCls}>
          <h2 className={sectionTitleCls}>4. Qualification & Experience</h2>
          <p className={`mt-1 ${mutedCls}`}>Education and prior work experience.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <label className={labelCls}>Highest Qualification<input className={inputCls} value={form.highestQualification} onChange={(e) => setField("highestQualification", e.target.value)} /></label>
            <label className={labelCls}>Specialization<input className={inputCls} value={form.specialization} onChange={(e) => setField("specialization", e.target.value)} /></label>
            <label className={labelCls}>University / Board<input className={inputCls} value={form.universityOrBoard} onChange={(e) => setField("universityOrBoard", e.target.value)} /></label>
            <label className={labelCls}>Passing Year<input className={inputCls} value={form.passingYear} onChange={(e) => setField("passingYear", e.target.value.replace(/\D+/g, "").slice(0, 4))} placeholder="YYYY" /></label>
            <label className={labelCls}>Prior Experience<input className={inputCls} value={form.priorExperience} onChange={(e) => setField("priorExperience", e.target.value)} placeholder="e.g. 2 Years 6 Months" /></label>
            <label className={labelCls}>Previous Organisation<input className={inputCls} value={form.previousOrganisation} onChange={(e) => setField("previousOrganisation", e.target.value)} /></label>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className={cardCls}>
          <h2 className={sectionTitleCls}>5. Salary & Banking Details (INR)</h2>
          <p className={`mt-1 ${mutedCls}`}>Configure salary structure and payout details. All amounts are in INR (₹).</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <label className={labelCls}>Salary Structure Type
              <select className={inputCls} value={form.salaryStructureType} onChange={(e) => setField("salaryStructureType", e.target.value)}>
                <option value="">Select</option>
                {SALARY_STRUCTURE_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <label className={labelCls}>Basic Salary (₹)
              <input className={inputCls} type="number" min="0" step="0.01" value={form.basicSalary} onChange={(e) => setField("basicSalary", e.target.value)} />
            </label>
            <label className={labelCls}>Payment Mode
              <select className={inputCls} value={form.paymentMode} onChange={(e) => setField("paymentMode", e.target.value)}>
                <option value="">Select</option>
                {PAYMENT_MODE_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Allowances</h3>
                  <p className="text-xs text-slate-500">Add earnings like HRA, travel, incentive.</p>
                </div>
                <button type="button" className={btnSecondary} onClick={() => setField("allowances", [...form.allowances, { head: "", amount: "" }])}>+ Add Allowance</button>
              </div>
              <div className="mt-4 space-y-3">
                {form.allowances.length === 0 ? <p className="text-sm text-slate-500">No allowances added.</p> : null}
                {form.allowances.map((row, index) => (
                  <div key={`allowance-${index}`} className="grid gap-3 md:grid-cols-[1fr_160px_auto]">
                    <input className={inputCls} list="allowance-heads" placeholder="Allowance head" value={row.head} onChange={(e) => {
                      const next = [...form.allowances]; next[index] = { ...next[index], head: e.target.value }; setField("allowances", next);
                    }} />
                    <input className={inputCls} type="number" min="0" step="0.01" placeholder="Amount (₹)" value={row.amount} onChange={(e) => {
                      const next = [...form.allowances]; next[index] = { ...next[index], amount: e.target.value }; setField("allowances", next);
                    }} />
                    <button type="button" className={btnDanger} onClick={() => setField("allowances", form.allowances.filter((_, i) => i !== index))}>Remove</button>
                  </div>
                ))}
                <datalist id="allowance-heads">{config.allowanceHeads.map((h) => <option key={h} value={h} />)}</datalist>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Deductions</h3>
                  <p className="text-xs text-slate-500">Add deductions like PF, TDS, advance recovery.</p>
                </div>
                <button type="button" className={btnSecondary} onClick={() => setField("deductions", [...form.deductions, { head: "", amount: "" }])}>+ Add Deduction</button>
              </div>
              <div className="mt-4 space-y-3">
                {form.deductions.length === 0 ? <p className="text-sm text-slate-500">No deductions added.</p> : null}
                {form.deductions.map((row, index) => (
                  <div key={`deduction-${index}`} className="grid gap-3 md:grid-cols-[1fr_160px_auto]">
                    <input className={inputCls} list="deduction-heads" placeholder="Deduction head" value={row.head} onChange={(e) => {
                      const next = [...form.deductions]; next[index] = { ...next[index], head: e.target.value }; setField("deductions", next);
                    }} />
                    <input className={inputCls} type="number" min="0" step="0.01" placeholder="Amount (₹)" value={row.amount} onChange={(e) => {
                      const next = [...form.deductions]; next[index] = { ...next[index], amount: e.target.value }; setField("deductions", next);
                    }} />
                    <button type="button" className={btnDanger} onClick={() => setField("deductions", form.deductions.filter((_, i) => i !== index))}>Remove</button>
                  </div>
                ))}
                <datalist id="deduction-heads">{config.deductionHeads.map((h) => <option key={h} value={h} />)}</datalist>
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Basic</div><div className="mt-1 text-lg font-bold text-slate-900">{formatINR(totals.basic)}</div></div>
            <div className="rounded-xl bg-emerald-50 p-4"><div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Allowances</div><div className="mt-1 text-lg font-bold text-emerald-800">{formatINR(totals.allowances)}</div></div>
            <div className="rounded-xl bg-rose-50 p-4"><div className="text-xs font-semibold uppercase tracking-wide text-rose-700">Deductions</div><div className="mt-1 text-lg font-bold text-rose-800">{formatINR(totals.deductions)}</div></div>
            <div className="rounded-xl bg-sky-50 p-4"><div className="text-xs font-semibold uppercase tracking-wide text-sky-700">Net Monthly Salary</div><div className="mt-1 text-lg font-bold text-sky-900">{formatINR(totals.net)}</div></div>
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 p-4">
            <h3 className="font-semibold text-slate-900">Bank / Payout Details</h3>
            <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <label className={labelCls}>Account Holder Name<input className={inputCls} value={form.bankDetails.accountHolderName} onChange={(e) => setNested("bankDetails", "accountHolderName", e.target.value)} /></label>
              <label className={labelCls}>Bank Name & Branch<input className={inputCls} value={form.bankDetails.bankNameAndBranch} onChange={(e) => setNested("bankDetails", "bankNameAndBranch", e.target.value)} /></label>
              <label className={labelCls}>Account Number<input className={inputCls} value={form.bankDetails.accountNumber} onChange={(e) => setNested("bankDetails", "accountNumber", e.target.value.replace(/\s+/g, ""))} /></label>
              <label className={labelCls}>IFSC Code<input className={inputCls} value={form.bankDetails.ifscCode} onChange={(e) => setNested("bankDetails", "ifscCode", e.target.value.toUpperCase())} placeholder="e.g. SBIN0000123" /></label>
              <label className={labelCls}>UPI ID<input className={inputCls} value={form.bankDetails.upiId} onChange={(e) => setNested("bankDetails", "upiId", e.target.value)} placeholder="name@upi" /></label>
            </div>
            <p className="mt-3 text-xs text-slate-500">Bank/IFSC is recommended for Bank Transfer mode. UPI is recommended for UPI mode. Cash/Cheque can leave these blank.</p>
          </div>
        </div>
      )}

      {step === 5 && (
        <div className={cardCls}>
          <h2 className={sectionTitleCls}>6. KYC & Documents</h2>
          <p className={`mt-1 ${mutedCls}`}>Store identity numbers and document links/files. Documents are uploaded to Cloudinary when configured.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <label className={labelCls}>Aadhaar Number
              <input className={inputCls} value={form.aadhaarNumber} onChange={(e) => setField("aadhaarNumber", e.target.value.replace(/\D+/g, "").slice(0, 12))} placeholder="12-digit Aadhaar" />
            </label>
            <label className={labelCls}>PAN Number
              <input className={inputCls} value={form.panNumber} onChange={(e) => setField("panNumber", e.target.value.toUpperCase().slice(0, 10))} placeholder="ABCDE1234F" />
            </label>
          </div>

          <div className="mt-6 grid gap-4 xl:grid-cols-2">
            {([
              ["aadhaarCopy", "Aadhaar Copy"],
              ["panCopy", "PAN Copy"],
              ["resume", "Resume"],
              ["appointmentLetter", "Appointment Letter"],
            ] as const).map(([key, label]) => {
              const file = form.documents[key];
              return (
                <div key={key} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-slate-900">{label}</h3>
                      <p className="text-xs text-slate-500">Upload PDF/DOC/DOCX/JPG/PNG or paste a URL.</p>
                    </div>
                    {file.url ? <a className="text-sm font-semibold text-sky-700 hover:underline" href={file.url} target="_blank" rel="noreferrer">View</a> : null}
                  </div>
                  <div className="mt-3 space-y-3">
                    <input type="file" accept=".pdf,.doc,.docx,image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFileUpload(f, key); e.currentTarget.value = ""; }} className="block text-sm text-slate-600" />
                    <input className={inputCls} placeholder="Document URL" value={file.url} onChange={(e) => setForm((prev) => ({ ...prev, documents: { ...prev.documents, [key]: { ...prev.documents[key], url: e.target.value } } }))} />
                    <input className={inputCls} placeholder="File name (optional)" value={file.fileName || ""} onChange={(e) => setForm((prev) => ({ ...prev, documents: { ...prev.documents, [key]: { ...prev.documents[key], fileName: e.target.value } } }))} />
                    <div className="flex items-center gap-2">
                      {file.url ? <button type="button" className={btnSecondary} onClick={() => setForm((prev) => ({ ...prev, documents: { ...prev.documents, [key]: { url: "", publicId: "", fileName: "" } } }))}>Remove</button> : null}
                      {uploading === key ? <span className="text-xs text-slate-500">Uploading...</span> : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">Qualification Certificates (multiple)</h3>
                <p className="text-xs text-slate-500">Upload one or more certificates.</p>
              </div>
              <label className={btnSecondary}>
                {uploading === "qualificationCertificates" ? "Uploading..." : "+ Add Certificate"}
                <input type="file" className="hidden" accept=".pdf,.doc,.docx,image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFileUpload(f, "qualificationCertificates"); e.currentTarget.value = ""; }} />
              </label>
            </div>
            <div className="mt-4 space-y-3">
              {form.documents.qualificationCertificates.length === 0 ? <p className="text-sm text-slate-500">No qualification certificates added.</p> : null}
              {form.documents.qualificationCertificates.map((file, index) => (
                <div key={`cert-${index}`} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                  <input className={inputCls} value={file.fileName || ""} onChange={(e) => {
                    const next = [...form.documents.qualificationCertificates]; next[index] = { ...next[index], fileName: e.target.value };
                    setForm((prev) => ({ ...prev, documents: { ...prev.documents, qualificationCertificates: next } }));
                  }} placeholder="File name" />
                  <input className={inputCls} value={file.url} onChange={(e) => {
                    const next = [...form.documents.qualificationCertificates]; next[index] = { ...next[index], url: e.target.value };
                    setForm((prev) => ({ ...prev, documents: { ...prev.documents, qualificationCertificates: next } }));
                  }} placeholder="URL" />
                  <div className="flex items-center gap-2">
                    {file.url ? <a className="text-sm font-semibold text-sky-700 hover:underline" href={file.url} target="_blank" rel="noreferrer">View</a> : null}
                    <button type="button" className={btnDanger} onClick={() => setForm((prev) => ({ ...prev, documents: { ...prev.documents, qualificationCertificates: prev.documents.qualificationCertificates.filter((_, i) => i !== index) } }))}>Remove</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {step === 6 && (
        <div className={cardCls}>
          <h2 className={sectionTitleCls}>7. System Access & Review</h2>
          <p className={`mt-1 ${mutedCls}`}>Optional portal login for the employee. Password is stored as a bcrypt hash (never plain text).</p>

          <div className="mt-5 rounded-xl border border-slate-200 p-4">
            <label className="inline-flex items-center gap-3 text-sm font-medium text-slate-800">
              <input type="checkbox" checked={form.portalAccess.enabled} onChange={(e) => setNested("portalAccess", "enabled", e.target.checked)} />
              Enable Portal Login
            </label>
            {form.portalAccess.enabled ? (
              <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <label className={labelCls}>Login Email
                  <input className={inputCls} type="email" value={form.portalAccess.loginEmail} onChange={(e) => setNested("portalAccess", "loginEmail", e.target.value)} placeholder="employee@rcld.org" />
                </label>
                <label className={labelCls}>Role
                  <select className={inputCls} value={form.portalAccess.role} onChange={(e) => setNested("portalAccess", "role", e.target.value)}>
                    <option value="EMPLOYEE">EMPLOYEE</option>
                    <option value="ADMIN">ADMIN</option>
                    <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                  </select>
                </label>
                <label className={labelCls}>Password {mode === "edit" ? "(leave blank to keep existing)" : ""}
                  <div className="flex gap-2">
                    <input className={inputCls} type="text" value={form.portalAccess.password} onChange={(e) => setNested("portalAccess", "password", e.target.value)} placeholder={mode === "edit" ? "Leave blank to keep current password" : "Set a strong password"} />
                    <button type="button" className={btnSecondary} onClick={() => setNested("portalAccess", "password", makePassword())}>Generate</button>
                  </div>
                </label>
              </div>
            ) : <p className="mt-3 text-sm text-slate-500">Portal access is disabled. You can enable it later from Edit.</p>}
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="font-semibold text-slate-900">Quick Review</h3>
            <div className="mt-3 grid gap-3 text-sm text-slate-700 md:grid-cols-2 xl:grid-cols-3">
              <div><span className="font-medium text-slate-900">Name:</span> {form.fullName || "—"}</div>
              <div><span className="font-medium text-slate-900">Mobile:</span> {form.primaryMobile || "—"}</div>
              <div><span className="font-medium text-slate-900">Department:</span> {form.department || "—"}</div>
              <div><span className="font-medium text-slate-900">Designation:</span> {form.designation || "—"}</div>
              <div><span className="font-medium text-slate-900">Status:</span> {form.status || "—"}</div>
              <div><span className="font-medium text-slate-900">Net Monthly Salary:</span> {formatINR(totals.net)}</div>
            </div>
            <p className="mt-3 text-xs text-slate-500">Saving will not delete or overwrite unrelated existing records. Employee records are soft-deleted only.</p>
          </div>
        </div>
      )}

      <div className="sticky bottom-3 z-10 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="text-sm text-slate-600">Step {step + 1} of {STEPS.length}: <span className="font-semibold text-slate-900">{STEPS[step]}</span></div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnSecondary} onClick={() => router.push(mode === "edit" && employeeId ? `/dashboard/employees/${encodeURIComponent(employeeId)}` : "/dashboard/employees")}>Cancel</button>
            <button type="button" className={btnSecondary} onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Previous</button>
            {step < STEPS.length - 1 ? (
              <button type="button" className={btnPrimary} onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>Next</button>
            ) : null}
            <button type="button" className={btnPrimary} onClick={() => void handleSubmit()} disabled={saving || Boolean(uploading)}>
              {saving ? "Saving..." : mode === "create" ? "Save Employee" : "Update Employee"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
