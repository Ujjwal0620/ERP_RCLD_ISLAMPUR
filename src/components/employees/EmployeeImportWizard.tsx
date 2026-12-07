"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, UploadCloud } from "lucide-react";

type PreviewIssue = { field: string; message: string; severity: "error" | "warning" };

type PreviewRow = {
  rowNumber: number;
  action: "create" | "duplicate" | "error";
  data: {
    employeeId: string;
    fullName: string;
    primaryMobile: string;
    department: string;
    designation: string;
    status: string;
    employmentType: string;
    personalEmail: string;
    aadhaarNumber: string;
    dateOfJoining: string | null;
  };
  issues: PreviewIssue[];
  duplicateMatches: { id: string; employeeId: string; fullName: string; matchedBy: string[] }[];
};

type PreviewResponse = {
  ok?: boolean;
  fileName?: string;
  sheetName?: string;
  sheetNames?: string[];
  headers?: string[];
  suggestedMapping?: Record<string, string>;
  summary?: { totalRows: number; validRows: number; duplicateRows: number; errorRows: number };
  rows?: PreviewRow[];
  error?: string;
};

type CommitResponse = {
  ok?: boolean;
  mode?: string;
  summary?: {
    totalRows: number;
    insertedCount: number;
    updatedCount: number;
    skippedCount: number;
    failedCount: number;
  };
  failedRows?: { rowNumber: number; name: string; reason: string }[];
  error?: string;
};

const FIELD_OPTIONS: { value: string; label: string }[] = [
  { value: "employeeId", label: "Employee ID" },
  { value: "fullName", label: "Full Name" },
  { value: "fatherOrSpouseName", label: "Father/Spouse Name" },
  { value: "dob", label: "DOB" },
  { value: "gender", label: "Gender" },
  { value: "bloodGroup", label: "Blood Group" },
  { value: "maritalStatus", label: "Marital Status" },
  { value: "primaryMobile", label: "Primary Mobile" },
  { value: "alternateMobile", label: "Alternate Mobile" },
  { value: "personalEmail", label: "Personal Email" },
  { value: "presentStreet", label: "Present Address" },
  { value: "presentCity", label: "Present City" },
  { value: "presentState", label: "Present State" },
  { value: "presentPinCode", label: "Present PIN Code" },
  { value: "permanentSameAsPresent", label: "Permanent Same As Present" },
  { value: "permanentStreet", label: "Permanent Address" },
  { value: "permanentCity", label: "Permanent City" },
  { value: "permanentState", label: "Permanent State" },
  { value: "permanentPinCode", label: "Permanent PIN Code" },
  { value: "emergencyContactName", label: "Emergency Contact Name" },
  { value: "emergencyContactRelation", label: "Emergency Contact Relation" },
  { value: "emergencyContactPhone", label: "Emergency Contact Phone" },
  { value: "dateOfJoining", label: "Date Of Joining" },
  { value: "employmentType", label: "Employment Type" },
  { value: "department", label: "Department" },
  { value: "designation", label: "Designation" },
  { value: "assignedSkills", label: "Assigned Skills" },
  { value: "shiftTimings", label: "Shift Timings" },
  { value: "reportingManager", label: "Reporting Manager" },
  { value: "status", label: "Status" },
  { value: "relievingDate", label: "Relieving Date" },
  { value: "highestQualification", label: "Highest Qualification" },
  { value: "specialization", label: "Specialization" },
  { value: "universityOrBoard", label: "University/Board" },
  { value: "passingYear", label: "Passing Year" },
  { value: "priorExperience", label: "Prior Experience" },
  { value: "previousOrganisation", label: "Previous Organisation" },
  { value: "salaryStructureType", label: "Salary Structure Type" },
  { value: "basicSalary", label: "Basic Salary" },
  { value: "allowances", label: "Allowances" },
  { value: "deductions", label: "Deductions" },
  { value: "paymentMode", label: "Payment Mode" },
  { value: "accountHolderName", label: "Account Holder Name" },
  { value: "bankNameAndBranch", label: "Bank Name & Branch" },
  { value: "accountNumber", label: "Account Number" },
  { value: "ifscCode", label: "IFSC" },
  { value: "upiId", label: "UPI ID" },
  { value: "aadhaarNumber", label: "Aadhaar Number" },
  { value: "panNumber", label: "PAN Number" },
  { value: "profilePhotoUrl", label: "Profile Photo URL" },
  { value: "aadhaarCopyUrl", label: "Aadhaar Copy URL" },
  { value: "panCopyUrl", label: "PAN Copy URL" },
  { value: "resumeUrl", label: "Resume URL" },
  { value: "qualificationCertificatesUrls", label: "Qualification Certificates URLs" },
  { value: "appointmentLetterUrl", label: "Appointment Letter URL" },
  { value: "portalAccessEnabled", label: "Portal Access Enabled" },
  { value: "portalLoginEmail", label: "Portal Login Email" },
  { value: "portalRole", label: "Portal Role" },
];

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100";
const cardCls = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60";
const btnSecondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60";

const STEPS = ["Upload & Template", "Column Mapping", "Validation & Duplicates", "Import Result"];

function isSpreadsheet(file: File) {
  return /\.(csv|xlsx|xls)$/i.test(file.name);
}

function downloadCsv(fileName: string, rows: string[][]) {
  const escape = (value: string) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const csv = rows.map((row) => row.map(escape).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export default function EmployeeImportWizard() {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState("");
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [sheetName, setSheetName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mode, setMode] = useState<"skip" | "update">("skip");
  const [result, setResult] = useState<CommitResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement | null>(null);

  function buildForm(target: File, options: { sheet?: string; mapping?: Record<string, string> }) {
    const body = new FormData();
    body.append("file", target);
    if (options.sheet) body.append("sheetName", options.sheet);
    if (options.mapping && Object.keys(options.mapping).length) body.append("mapping", JSON.stringify(options.mapping));
    return body;
  }

  async function requestPreview(target: File, options: { sheet?: string; mapping?: Record<string, string> } = {}) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/employees/import/preview", { method: "POST", body: buildForm(target, options) });
      const data = (await response.json().catch(() => ({}))) as PreviewResponse;
      if (!response.ok && !data.headers?.length) throw new Error(data.error || "Unable to read the uploaded file.");
      return { data, ok: response.ok };
    } finally {
      setLoading(false);
    }
  }

  async function handleFile(selected: File | null) {
    if (!selected) return;
    if (!isSpreadsheet(selected)) {
      setError("Only .csv, .xlsx, and .xls files are supported.");
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setError("File is too large. Max 10 MB.");
      return;
    }
    setFile(selected);
    setFileName(selected.name);
    setPreview(null);
    setResult(null);
    setSheetNames([]);
    setSheetName("");
    setHeaders([]);
    setMapping({});
    try {
      const { data, ok } = await requestPreview(selected);
      if (data.headers?.length) {
        setHeaders(data.headers);
        setSheetNames(data.sheetNames || []);
        setSheetName(data.sheetName || "");
        setMapping(data.suggestedMapping || {});
        setStep(1);
        if (!ok) setError(data.error || "Map the Full Name column to continue.");
      } else {
        setError(data.error || "Unable to read the uploaded file.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to read the uploaded file.");
    }
  }

  async function changeSheet(nextSheet: string) {
    if (!file) return;
    setSheetName(nextSheet);
    try {
      const { data } = await requestPreview(file, { sheet: nextSheet });
      if (data.headers?.length) {
        setHeaders(data.headers);
        setMapping(data.suggestedMapping || {});
        setPreview(null);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to read the selected sheet.");
    }
  }

  async function validateRows() {
    if (!file) return;
    if (!Object.values(mapping).includes("fullName")) {
      setError("Map the Full Name column before validating rows.");
      return;
    }
    try {
      const { data, ok } = await requestPreview(file, { sheet: sheetName, mapping });
      if (!ok) throw new Error(data.error || "Unable to validate rows.");
      setPreview(data);
      setStep(2);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to validate rows.");
    }
  }

  async function commitImport() {
    if (!file || !preview) return;
    setCommitting(true);
    setError("");
    try {
      const body = buildForm(file, { sheet: sheetName, mapping });
      body.append("mode", mode);
      const response = await fetch("/api/employees/import/commit", { method: "POST", body });
      const data = (await response.json().catch(() => ({}))) as CommitResponse;
      if (!response.ok) throw new Error(data.error || "Import failed.");
      setResult(data);
      setStep(3);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Import failed.");
    } finally {
      setCommitting(false);
    }
  }

  async function downloadTemplate(format: "xlsx" | "csv") {
    setError("");
    try {
      const response = await fetch(`/api/employees/template?format=${format}`);
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Unable to download the template.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `employee-import-template.${format}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to download the template.");
    }
  }

  function downloadFailedRows() {
    const rows = result?.failedRows || [];
    downloadCsv(`employee-import-failed-rows-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Row Number", "Name", "Reason"],
      ...rows.map((row) => [String(row.rowNumber), row.name, row.reason]),
    ]);
  }

  function startOver() {
    setStep(0);
    setFile(null);
    setFileName("");
    setHeaders([]);
    setMapping({});
    setPreview(null);
    setResult(null);
    setError("");
    setSheetNames([]);
    setSheetName("");
    setMode("skip");
  }

  const previewRows = preview?.rows || [];
  const shownRows = previewRows.slice(0, 100);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">Employee Management / Data Migration</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Bulk Import Employees</h1>
          <p className="mt-1 text-sm text-slate-500">
            Upload a CSV or Excel sheet, map columns, validate duplicates and import safely.
          </p>
        </div>
        <Link href="/dashboard/employees" className={btnSecondary}>
          <ArrowLeft size={15} /> Back to employees
        </Link>
      </div>

      <div className={cardCls}>
        <div className="grid gap-2 sm:grid-cols-4">
          {STEPS.map((label, index) => (
            <div
              key={label}
              className={`rounded-xl px-3 py-2 text-xs font-semibold ${index === step ? "bg-sky-700 text-white" : index < step ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
            >
              {index + 1}. {label}
            </div>
          ))}
        </div>
      </div>

      {error ? <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      {step === 0 ? (
        <div className={cardCls}>
          <h2 className="text-base font-semibold text-slate-900">1. Upload your file</h2>
          <p className="mt-1 text-sm text-slate-500">
            Drag and drop a .csv, .xlsx or .xls file (max 10 MB, up to 2000 rows). Multi-sheet workbooks let you pick a sheet.
          </p>
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void handleFile(event.dataTransfer.files?.[0] || null);
            }}
            className="mt-4 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center"
          >
            <UploadCloud className="text-slate-400" size={36} />
            <p className="text-sm font-semibold text-slate-800">Drop your employee spreadsheet here</p>
            <p className="text-xs text-slate-500">or</p>
            <button type="button" className={btnPrimary} onClick={() => fileInput.current?.click()}>
              Choose file
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(event) => {
                void handleFile(event.target.files?.[0] || null);
                event.currentTarget.value = "";
              }}
            />
            {fileName ? <p className="mt-2 text-xs font-semibold text-slate-700">Selected: {fileName}</p> : null}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void downloadTemplate("xlsx")} className={btnSecondary}>
              <Download size={15} /> Download Excel Template
            </button>
            <button type="button" onClick={() => void downloadTemplate("csv")} className={btnSecondary}>
              <Download size={15} /> Download CSV Template
            </button>
          </div>

          {sheetNames.length > 1 ? (
            <label className="mt-5 flex max-w-sm flex-col gap-1.5 text-sm font-medium text-slate-700">
              Sheet to import
              <select className={inputCls} value={sheetName} onChange={(event) => void changeSheet(event.target.value)}>
                {sheetNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
          ) : null}
          {loading ? <p className="mt-3 text-sm text-slate-500">Reading file…</p> : null}
        </div>
      ) : null}

      {step === 1 ? (
        <div className={cardCls}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">2. Match columns</h2>
              <p className="mt-1 text-sm text-slate-500">
                Columns were matched automatically. Adjust any dropdown, or set it to “Ignore”.
              </p>
            </div>
            <div className="text-sm text-slate-600">
              <b>{fileName}</b>
              {sheetName ? <span> · {sheetName}</span> : null}
            </div>
          </div>
          {sheetNames.length > 1 ? (
            <label className="mt-4 flex max-w-sm flex-col gap-1.5 text-sm font-medium text-slate-700">
              Sheet
              <select className={inputCls} value={sheetName} onChange={(event) => void changeSheet(event.target.value)}>
                {sheetNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {headers.map((header) => (
              <label key={header} className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                <span className="truncate" title={header}>{header}</span>
                <select
                  className={inputCls}
                  value={mapping[header] || ""}
                  onChange={(event) => setMapping((current) => ({ ...current, [header]: event.target.value }))}
                >
                  <option value="">Ignore this column</option>
                  {FIELD_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap justify-between gap-2">
            <button type="button" className={btnSecondary} onClick={startOver}>Change file</button>
            <button type="button" className={btnPrimary} disabled={loading} onClick={() => void validateRows()}>
              {loading ? "Validating…" : "Validate Rows"}
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 && preview ? (
        <div className="space-y-4">
          <div className={`${cardCls} flex flex-wrap gap-3`}>
            <div className="rounded-xl bg-slate-100 px-4 py-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Total Rows</div>
              <div className="text-xl font-bold text-slate-900">{preview.summary?.totalRows ?? 0}</div>
            </div>
            <div className="rounded-xl bg-emerald-50 px-4 py-3">
              <div className="text-xs font-semibold uppercase text-emerald-700">Ready to Import</div>
              <div className="text-xl font-bold text-emerald-800">{preview.summary?.validRows ?? 0}</div>
            </div>
            <div className="rounded-xl bg-amber-50 px-4 py-3">
              <div className="text-xs font-semibold uppercase text-amber-700">Duplicates Found</div>
              <div className="text-xl font-bold text-amber-800">{preview.summary?.duplicateRows ?? 0}</div>
            </div>
            <div className="rounded-xl bg-rose-50 px-4 py-3">
              <div className="text-xs font-semibold uppercase text-rose-700">Errors Found</div>
              <div className="text-xl font-bold text-rose-800">{preview.summary?.errorRows ?? 0}</div>
            </div>
          </div>

          <div className={cardCls}>
            <h2 className="text-base font-semibold text-slate-900">3. Validation &amp; duplicate handling</h2>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              <label className={`flex cursor-pointer gap-3 rounded-xl border px-4 py-3 ${mode === "skip" ? "border-sky-400 bg-sky-50" : "border-slate-200"}`}>
                <input type="radio" name="duplicate-mode" checked={mode === "skip"} onChange={() => setMode("skip")} />
                <span>
                  <b className="block text-sm text-slate-900">Skip Duplicates (Safe Default)</b>
                  <small className="text-xs text-slate-500">Only insert new employees. Existing matches are left untouched.</small>
                </span>
              </label>
              <label className={`flex cursor-pointer gap-3 rounded-xl border px-4 py-3 ${mode === "update" ? "border-sky-400 bg-sky-50" : "border-slate-200"}`}>
                <input type="radio" name="duplicate-mode" checked={mode === "update"} onChange={() => setMode("update")} />
                <span>
                  <b className="block text-sm text-slate-900">Update Non-Empty Fields Only</b>
                  <small className="text-xs text-slate-500">Merge incoming values into matched employees without wiping photos, documents or passwords.</small>
                </span>
              </label>
            </div>
          </div>

          <div className={cardCls}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-base font-semibold text-slate-900">Preview</h2>
              <span className="text-xs text-slate-500">
                Showing {shownRows.length} of {previewRows.length} rows
              </span>
            </div>
            <div className="mt-3 max-h-[460px] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Employee ID</th>
                    <th className="px-3 py-2">Mobile</th>
                    <th className="px-3 py-2">Department</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {shownRows.map((row) => {
                    const tone = row.action === "error" ? "bg-rose-50" : row.action === "duplicate" ? "bg-amber-50" : "";
                    return (
                      <tr key={row.rowNumber} className={`border-b border-slate-100 ${tone}`}>
                        <td className="px-3 py-2 tabular-nums text-slate-500">{row.rowNumber}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{row.data.fullName || "—"}</td>
                        <td className="px-3 py-2 text-slate-700">{row.data.employeeId || "Auto"}</td>
                        <td className="px-3 py-2 text-slate-700">{row.data.primaryMobile || "—"}</td>
                        <td className="px-3 py-2 text-slate-700">{row.data.department || "—"}</td>
                        <td className="px-3 py-2 text-slate-700">{row.data.status || "—"}</td>
                        <td className="px-3 py-2">
                          {row.action === "create" ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">Ready</span>
                          ) : row.action === "duplicate" ? (
                            <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">
                              Duplicate{row.duplicateMatches?.[0] ? ` (${row.duplicateMatches[0].employeeId || row.duplicateMatches[0].matchedBy.join(", ")})` : ""}
                            </span>
                          ) : (
                            <span className="rounded-full bg-rose-100 px-2 py-1 text-xs font-semibold text-rose-800">
                              {row.issues.find((issue) => issue.severity === "error")?.message || "Error"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {committing ? (
            <div className={cardCls}>
              <div className="flex items-center gap-3 text-sm font-semibold text-slate-800">
                <FileSpreadsheet size={18} /> Importing employees… please keep this page open.
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-1/2 animate-pulse rounded-full bg-sky-600" />
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className={btnSecondary} onClick={() => setStep(1)}>Back to mapping</button>
            <button type="button" className={btnPrimary} disabled={committing} onClick={() => void commitImport()}>
              {committing ? "Importing…" : `Import Employees (${mode === "skip" ? "Skip duplicates" : "Update non-empty"})`}
            </button>
          </div>
        </div>
      ) : null}

      {step === 3 && result?.summary ? (
        <div className="space-y-4">
          <div className={`${cardCls} flex items-center gap-3 border-emerald-200`}>
            <CheckCircle2 className="text-emerald-600" size={28} />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Import completed</h2>
              <p className="text-sm text-slate-500">
                {result.summary.totalRows} rows processed with the {result.mode === "update" ? "update non-empty fields" : "skip duplicates"} strategy.
              </p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className={`${cardCls} p-4`}><div className="text-xs font-semibold uppercase text-emerald-700">Inserted</div><div className="text-2xl font-bold text-slate-900">{result.summary.insertedCount}</div></div>
            <div className={`${cardCls} p-4`}><div className="text-xs font-semibold uppercase text-sky-700">Updated</div><div className="text-2xl font-bold text-slate-900">{result.summary.updatedCount}</div></div>
            <div className={`${cardCls} p-4`}><div className="text-xs font-semibold uppercase text-amber-700">Skipped</div><div className="text-2xl font-bold text-slate-900">{result.summary.skippedCount}</div></div>
            <div className={`${cardCls} p-4`}><div className="text-xs font-semibold uppercase text-rose-700">Failed</div><div className="text-2xl font-bold text-slate-900">{result.summary.failedCount}</div></div>
          </div>

          {result.failedRows?.length ? (
            <div className={cardCls}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900">Failed rows</h3>
                <button type="button" className={btnSecondary} onClick={downloadFailedRows}>
                  <Download size={15} /> Download Failed Rows (.csv)
                </button>
              </div>
              <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.failedRows.map((row) => (
                      <tr key={`${row.rowNumber}-${row.name}`} className="border-b border-slate-100 last:border-0">
                        <td className="px-3 py-2 tabular-nums text-slate-500">{row.rowNumber}</td>
                        <td className="px-3 py-2 text-slate-800">{row.name || "—"}</td>
                        <td className="px-3 py-2 text-rose-700">{row.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className={btnSecondary} onClick={startOver}>Import another file</button>
            <Link href="/dashboard/employees" className={btnPrimary}>Go to Employee Directory</Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
