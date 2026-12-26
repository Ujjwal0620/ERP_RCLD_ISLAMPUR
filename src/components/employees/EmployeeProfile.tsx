"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, FileText, Pencil } from "lucide-react";
import { STATUS_OPTIONS } from "./employee-types";

type AnyRecord = Record<string, unknown>;

type ProfileBatch = {
  id: string;
  code: string;
  name: string;
  series: string[];
  courseName: string;
  days: string[];
  timing: string;
  status: string;
};

type ProfileAttendance = {
  date: string;
  status: string;
  punchIn: string | null;
  punchOut: string | null;
};

type ProfileTask = {
  id: string;
  title: string;
  category: string;
  priority: string;
  status: string;
  taskDate: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
};

type Props = {
  employee: AnyRecord;
  batches?: ProfileBatch[];
  attendance?: ProfileAttendance[];
  tasks?: ProfileTask[];
};

type Tab = "overview" | "batches" | "attendance" | "tasks" | "payroll";

const cardCls = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const labelCls = "text-xs font-semibold uppercase tracking-wide text-slate-500";

function formatINR(value: unknown) {
  const number = Number(value ?? 0);
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number.isFinite(number) ? number : 0);
}

function formatDate(value: unknown) {
  if (!value) return "—";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(date);
}

function formatTime(value: unknown) {
  if (!value) return "—";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(date);
}

function text(value: unknown, fallback = "—") {
  const cleaned = String(value ?? "").trim();
  return cleaned || fallback;
}

function object(value: unknown): AnyRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as AnyRecord) : {};
}

function Field({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <div className={labelCls}>{label}</div>
      <div className="mt-1 text-sm font-medium text-slate-900">{text(value)}</div>
    </div>
  );
}

function DocumentRow({ label, value, multiple }: { label: string; value: unknown; multiple?: boolean }) {
  const files = multiple
    ? (Array.isArray(value) ? value : []).map(object).filter((file) => String(file.url ?? "").trim())
    : [object(value)].filter((file) => String(file.url ?? "").trim());

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
          <FileText size={16} />
        </span>
        <div>
          <div className="text-sm font-semibold text-slate-900">{label}</div>
          <div className="text-xs text-slate-500">
            {files.length ? `${files.length} file${files.length === 1 ? "" : "s"}` : "Not uploaded"}
          </div>
        </div>
      </div>
      {files.length ? (
        <div className="flex flex-wrap justify-end gap-2">
          {files.map((file, index) => (
            <a key={index} href={String(file.url)} target="_blank" rel="noreferrer" className="rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100">
              {files.length > 1 ? `View ${index + 1}` : "View"}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const taskStatusTone = (status: string) => {
  if (status === "COMPLETED") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "IN_PROGRESS") return "bg-sky-50 text-sky-700 border-sky-200";
  if (status === "ON_HOLD") return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-slate-50 text-slate-600 border-slate-200";
};

const attTone = (status: string) => {
  if (status === "Present") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "Absent") return "bg-rose-50 text-rose-700 border-rose-200";
  return "bg-amber-50 text-amber-700 border-amber-200";
};

export default function EmployeeProfile({ employee, batches = [], attendance = [], tasks = [] }: Props) {
  const router = useRouter();
  const [showAadhaar, setShowAadhaar] = useState(false);
  const [status, setStatus] = useState(String(employee.status || "Active"));
  const [savingStatus, setSavingStatus] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("overview");

  const present = object(employee.presentAddress);
  const permanent = object(employee.permanentAddress);
  const emergency = object(employee.emergencyContact);
  const bank = object(employee.bankDetails);
  const documents = object(employee.documents);
  const portal = object(employee.portalAccess);
  const photo = object(employee.profilePhoto);

  const allowances = Array.isArray(employee.allowances) ? employee.allowances : [];
  const deductions = Array.isArray(employee.deductions) ? employee.deductions : [];
  const totals = useMemo(() => {
    const basic = Number(employee.basicSalary ?? 0) || 0;
    const allowanceTotal = allowances.reduce((sum, row) => sum + (Number(object(row).amount ?? 0) || 0), 0);
    const deductionTotal = deductions.reduce((sum, row) => sum + (Number(object(row).amount ?? 0) || 0), 0);
    return { basic, allowanceTotal, deductionTotal, net: Math.max(0, basic + allowanceTotal - deductionTotal) };
  }, [employee.basicSalary, allowances, deductions]);

  const tabs: Array<{ key: Tab; label: string; count?: number }> = [
    { key: "overview", label: "Overview" },
    { key: "batches", label: "Assigned Batches", count: batches.length },
    { key: "attendance", label: "Attendance", count: attendance.length },
    { key: "tasks", label: "Daily Tasks", count: tasks.length },
    { key: "payroll", label: "Payroll" },
  ];

  async function changeStatus() {
    setSavingStatus(true);
    setError("");
    try {
      const response = await fetch(`/api/employees/${encodeURIComponent(String(employee.id || employee.employeeId || ""))}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...employee, status }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to update status.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update status.");
    } finally {
      setSavingStatus(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/dashboard/employees" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900">
          <ArrowLeft size={15} /> Back to employees
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <select className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700" value={status} onChange={(event) => setStatus(event.target.value)}>
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
          <button type="button" onClick={() => void changeStatus()} disabled={savingStatus || status === String(employee.status || "Active")} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
            {savingStatus ? "Saving…" : "Change Status"}
          </button>
          <Link href={`/dashboard/tasks?employee=${encodeURIComponent(String(employee.id || ""))}`} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Assign Task
          </Link>
          <Link href={`/dashboard/employees/${encodeURIComponent(String(employee.id || employee.employeeId || ""))}/edit`} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-800">
            <Pencil size={15} /> Edit Employee
          </Link>
        </div>
      </div>

      {error ? <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      <div className={`${cardCls} flex flex-col gap-5 md:flex-row md:items-center`}>
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-2xl font-bold text-slate-600">
          {photo.url ? <img src={String(photo.url)} alt="" className="h-full w-full object-cover" /> : text(employee.fullName, "E").slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-slate-900">{text(employee.fullName)}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {text(employee.designation)} · {text(employee.department)} · {text(employee.employeeId)}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-semibold text-slate-700">{text(employee.status)}</span>
            {employee.employmentType ? <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-semibold text-slate-700">{String(employee.employmentType)}</span> : null}
            {employee.dateOfJoining ? <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-semibold text-slate-700">Joined {formatDate(employee.dateOfJoining)}</span> : null}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm md:w-72">
          <div className="rounded-xl bg-slate-50 p-3">
            <div className={labelCls}>Mobile</div>
            <div className="mt-1 font-semibold text-slate-900">{text(employee.primaryMobile)}</div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className={labelCls}>Personal Email</div>
            <div className="mt-1 break-all font-semibold text-slate-900">{text(employee.personalEmail)}</div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === item.key ? "bg-sky-700 text-white" : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            {item.label}
            {typeof item.count === "number" ? (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === item.key ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>
                {item.count}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid gap-5 xl:grid-cols-2">
          <div className={cardCls}>
            <h2 className="text-base font-semibold text-slate-900">1. Basic &amp; Personal</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Employee ID" value={employee.employeeId} />
              <Field label="Father / Spouse Name" value={employee.fatherOrSpouseName} />
              <Field label="Date of Birth" value={employee.dob ? formatDate(employee.dob) : ""} />
              <Field label="Gender" value={employee.gender} />
              <Field label="Blood Group" value={employee.bloodGroup} />
              <Field label="Marital Status" value={employee.maritalStatus} />
            </div>
          </div>

          <div className={cardCls}>
            <h2 className="text-base font-semibold text-slate-900">2. Contact &amp; Address</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Primary Mobile" value={employee.primaryMobile} />
              <Field label="Alternate Mobile" value={employee.alternateMobile} />
              <Field label="Present Address" value={[present.street, present.city, present.state, present.pinCode].filter(Boolean).join(", ")} />
              <Field label="Permanent Address" value={[permanent.street, permanent.city, permanent.state, permanent.pinCode].filter(Boolean).join(", ")} />
              <Field label="Emergency Contact" value={[emergency.name, emergency.relation, emergency.phone].filter(Boolean).join(" · ")} />
            </div>
          </div>

          <div className={cardCls}>
            <h2 className="text-base font-semibold text-slate-900">3. Employment &amp; Role</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Department" value={employee.department} />
              <Field label="Designation" value={employee.designation} />
              <Field label="Employment Type" value={employee.employmentType} />
              <Field label="Shift Timings" value={employee.shiftTimings} />
              <Field label="Reporting Manager" value={employee.reportingManager} />
              <Field label="Relieving Date" value={employee.relievingDate ? formatDate(employee.relievingDate) : ""} />
              <div className="sm:col-span-2">
                <Field label="Assigned Skills / Subjects" value={Array.isArray(employee.assignedSkills) ? employee.assignedSkills.join(", ") : ""} />
              </div>
            </div>
          </div>

          <div className={cardCls}>
            <h2 className="text-base font-semibold text-slate-900">4. Qualification &amp; Experience</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Highest Qualification" value={employee.highestQualification} />
              <Field label="Specialization" value={employee.specialization} />
              <Field label="University / Board" value={employee.universityOrBoard} />
              <Field label="Passing Year" value={employee.passingYear} />
              <Field label="Prior Experience" value={employee.priorExperience} />
              <Field label="Previous Organisation" value={employee.previousOrganisation} />
            </div>
          </div>

          <div className={cardCls}>
            <h2 className="text-base font-semibold text-slate-900">6. KYC &amp; Documents</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <div className={labelCls}>Aadhaar Number</div>
                <div className="mt-1 flex items-center gap-2 text-sm font-medium text-slate-900">
                  {showAadhaar ? text(employee.aadhaarNumber) : text(employee.aadhaarMasked || employee.aadhaarNumber)}
                  <button type="button" onClick={() => setShowAadhaar((value) => !value)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label={showAadhaar ? "Hide Aadhaar" : "Show Aadhaar"}>
                    {showAadhaar ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
              <Field label="PAN Number" value={employee.panNumber} />
            </div>
            <div className="mt-4 space-y-2">
              <DocumentRow label="Aadhaar Copy" value={documents.aadhaarCopy} />
              <DocumentRow label="PAN Copy" value={documents.panCopy} />
              <DocumentRow label="Resume" value={documents.resume} />
              <DocumentRow label="Qualification Certificates" value={documents.qualificationCertificates} multiple />
              <DocumentRow label="Appointment Letter" value={documents.appointmentLetter} />
            </div>
          </div>

          <div className={cardCls}>
            <h2 className="text-base font-semibold text-slate-900">7. System Access</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Portal Access" value={Boolean(portal.enabled) ? "Enabled" : "Disabled"} />
              <Field label="Login Email" value={portal.loginEmail} />
              <Field label="Role" value={portal.role} />
            </div>
            <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
              Passwords are never displayed. Existing passwords are preserved unless changed from the edit form.
            </p>
            <Link href="/dashboard/access-control" className="mt-3 inline-flex rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Manage Access in Access Control
            </Link>
          </div>
        </div>
      )}

      {tab === "batches" && (
        <div className={cardCls}>
          <h2 className="text-base font-semibold text-slate-900">Assigned Batches ({batches.length})</h2>
          <p className="mt-1 text-xs text-slate-500">Active batches where this employee is assigned as faculty (batch-level or day-wise slot).</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-2 py-2">Batch</th>
                  <th className="px-2 py-2">Series</th>
                  <th className="px-2 py-2">Course</th>
                  <th className="px-2 py-2">Days</th>
                  <th className="px-2 py-2">Timing</th>
                  <th className="px-2 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((batch) => (
                  <tr key={batch.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-2 py-2"><b>{batch.code}</b> {batch.name}</td>
                    <td className="px-2 py-2">{batch.series.join(", ") || "—"}</td>
                    <td className="px-2 py-2">{batch.courseName || "—"}</td>
                    <td className="px-2 py-2">{batch.days.join(", ") || "—"}</td>
                    <td className="px-2 py-2">{batch.timing || "—"}</td>
                    <td className="px-2 py-2">{batch.status || "—"}</td>
                  </tr>
                ))}
                {batches.length === 0 && (
                  <tr><td colSpan={6} className="px-2 py-8 text-center text-slate-500">No batches assigned.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "attendance" && (
        <div className={cardCls}>
          <h2 className="text-base font-semibold text-slate-900">Recent Attendance ({attendance.length})</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Punch In</th>
                  <th className="px-2 py-2">Punch Out</th>
                </tr>
              </thead>
              <tbody>
                {attendance.map((row) => (
                  <tr key={row.date} className="border-b border-slate-100 last:border-0">
                    <td className="px-2 py-2 tabular-nums">{row.date}</td>
                    <td className="px-2 py-2">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${attTone(row.status)}`}>{row.status || "—"}</span>
                    </td>
                    <td className="px-2 py-2 tabular-nums">{formatTime(row.punchIn)}</td>
                    <td className="px-2 py-2 tabular-nums">{formatTime(row.punchOut)}</td>
                  </tr>
                ))}
                {attendance.length === 0 && (
                  <tr><td colSpan={4} className="px-2 py-8 text-center text-slate-500">No attendance records yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className={cardCls}>
          <h2 className="text-base font-semibold text-slate-900">Daily Tasks ({tasks.length})</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-2 py-2">Task</th>
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Priority</th>
                  <th className="px-2 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => (
                  <tr key={task.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-2 py-2"><b>{task.title}</b><div className="text-xs text-slate-500">{task.category} · {task.allDay ? "All day" : `${task.startTime || "—"} – ${task.endTime || "—"}`}</div></td>
                    <td className="px-2 py-2 tabular-nums">{task.taskDate || "—"}</td>
                    <td className="px-2 py-2">{task.priority}</td>
                    <td className="px-2 py-2">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${taskStatusTone(task.status)}`}>{task.status.replace("_", " ")}</span>
                    </td>
                  </tr>
                ))}
                {tasks.length === 0 && (
                  <tr><td colSpan={4} className="px-2 py-8 text-center text-slate-500">No tasks assigned yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "payroll" && (
        <div className="grid gap-5 xl:grid-cols-2">
          <div className={cardCls}>
            <h2 className="text-base font-semibold text-slate-900">5. Salary &amp; Banking (INR)</h2>
            <div className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Basic Salary</span><b>{formatINR(totals.basic)}</b></div>
              {allowances.map((row, index) => (
                <div key={`allowance-${index}`} className="flex justify-between text-emerald-700">
                  <span>{text(object(row).head, "Allowance")}</span>
                  <b>{formatINR(object(row).amount)}</b>
                </div>
              ))}
              {deductions.map((row, index) => (
                <div key={`deduction-${index}`} className="flex justify-between text-rose-700">
                  <span>{text(object(row).head, "Deduction")}</span>
                  <b>-{formatINR(object(row).amount)}</b>
                </div>
              ))}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base">
                <span className="font-semibold text-slate-900">Net Monthly Salary</span>
                <b className="text-sky-800">{formatINR(totals.net)}</b>
              </div>
            </div>
          </div>
          <div className={cardCls}>
            <h2 className="text-base font-semibold text-slate-900">Salary Structure &amp; Bank</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Salary Structure" value={employee.salaryStructureType} />
              <Field label="Payment Mode" value={employee.paymentMode} />
              <Field label="Account Holder" value={bank.accountHolderName} />
              <Field label="Bank & Branch" value={bank.bankNameAndBranch} />
              <Field label="Account Number" value={bank.accountNumber} />
              <Field label="IFSC" value={bank.ifscCode} />
              <Field label="UPI ID" value={bank.upiId} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
