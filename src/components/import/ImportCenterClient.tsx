"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { normalizeStCode } from "@/lib/import/canonical";
import { dedupeFeeRows, dedupeStudentRows, summarizeFeeRowsBySheet, type FeeSheetSummary, type RawFeeRow, type RawStudentRow } from "@/lib/import/canonical-rows";
import { formatNumber } from "@/lib/format";

const STAGES = ["Reading & Validating File", "Importing Students", "Importing & Matching Fees", "Reconciling & Auditing", "Complete"];
const STUDENT_CHUNK = 500;
const FEE_CHUNK = 1000;

type Stats = { inserted: number; updated: number; skipped: number; duplicatesMerged: number; matchedFees: number; skippedUnmatchedFees: number; warnings: number; conflicts: number };
type Conflict = { stCode: string; rowNumber: number; primaryName: string; conflictingName: string; kind?: string };
type Parsed = { sheetNames: string[]; studentSheet: string | null; feeSheet: string | null; feeSheets?: string[]; studentRows: RawStudentRow[]; feeRows: RawFeeRow[] };
type Preflight = { mode: string; feeOnly?: boolean; totalStudents: number; existingStudents: number; newStudents: number; duplicateStudents: number; matchedFeeRows: number; skippedFeeRows: number; staleStudents: number; staleFees: number; matchedFeeCodes?: number; unmatchedFeeCodes?: string[] };

const emptyStats: Stats = { inserted: 0, updated: 0, skipped: 0, duplicatesMerged: 0, matchedFees: 0, skippedUnmatchedFees: 0, warnings: 0, conflicts: 0 };

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postJson<T>(url: string, payload: unknown, retries = 2): Promise<T> {
  let lastError = "REQUEST_FAILED";
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({})) as T & { error?: string };
      if (response.ok) return data;
      lastError = data.error || `HTTP_${response.status}`;
      if (response.status >= 400 && response.status < 500 && response.status !== 429 && response.status !== 409) break;
    } catch (error) {
      lastError = error instanceof Error ? error.message : "NETWORK_ERROR";
    }
    if (attempt < retries) await sleep(400 * (attempt + 1));
  }
  throw new Error(lastError);
}

function parseWorkbook(file: File): Promise<Parsed> {
  return new Promise((resolve, reject) => {
    const worker = new Worker("/import-worker.js");
    file.arrayBuffer().then((buffer) => {
      worker.onmessage = (event: MessageEvent<Parsed & { ok?: boolean; error?: string }>) => {
        const data = event.data;
        worker.terminate();
        if (!data.ok) reject(new Error(data.error || "WORKBOOK_PARSE_FAILED"));
        else resolve(data);
      };
      worker.onerror = (event) => {
        worker.terminate();
        reject(new Error(event.message || "WORKER_FAILED"));
      };
      worker.postMessage({ buffer }, [buffer]);
    }).catch(reject);
  });
}

function downloadCsv(filename: string, rows: Array<Record<string, unknown>>) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.join(","), ...rows.map((row) => headers.map((header) => escape(row[header])).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ImportCenterClient() {
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [stage, setStage] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [mode, setMode] = useState<"UPSERT" | "SYNC">("UPSERT");
  const [confirmSync, setConfirmSync] = useState(false);
  const [reconcileExisting, setReconcileExisting] = useState(false);
  const [studentsDone, setStudentsDone] = useState(0);
  const [feesDone, setFeesDone] = useState(0);
  const [stats, setStats] = useState<Stats>(emptyStats);
  const [speed, setSpeed] = useState(0);
  const [eta, setEta] = useState("—");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [preflight, setPreflight] = useState<Preflight | null>(null);
  const [studentRows, setStudentRows] = useState<RawStudentRow[]>([]);
  const [matchedFeeRows, setMatchedFeeRows] = useState<RawFeeRow[]>([]);
  const [sheetSummaries, setSheetSummaries] = useState<FeeSheetSummary[]>([]);
  const [unmatchedStCodes, setUnmatchedStCodes] = useState<string[]>([]);
  const [duplicateStudents, setDuplicateStudents] = useState(0);
  const [duplicateFees, setDuplicateFees] = useState(0);
  const pausedRef = useRef(false);
  const cancelledRef = useRef(false);
  const sessionRef = useRef("");

  const totalRows = studentRows.length + matchedFeeRows.length;
  const doneRows = studentsDone + feesDone;
  const percent = totalRows ? Math.min(100, Math.round((doneRows / totalRows) * 100)) : 0;

  async function runPreflight(source: Parsed, selectedMode: "UPSERT" | "SYNC") {
    const studentDedupe = dedupeStudentRows(source.studentRows);
    const feeDedupe = dedupeFeeRows(source.feeRows);
    const rowCode = (row: RawFeeRow) => normalizeStCode(row.St_Code ?? row.stCode ?? row.RegistrationNo ?? row.registrationNo);
    const studentCodes = new Set(studentDedupe.rows.map((row) => normalizeStCode(row.stCode)).filter(Boolean));
    const feeOnly = studentCodes.size === 0;
    // A payment-list-only workbook has no student master: every fee row is a
    // candidate and the server matches it against MongoDB by St_Code. In the
    // standard two-sheet flow, rows absent from Sheet 1 stay skipped.
    const matched = feeOnly ? feeDedupe.rows : feeDedupe.rows.filter((row) => studentCodes.has(rowCode(row)));
    const unmatched = feeOnly ? [] : feeDedupe.rows.filter((row) => !studentCodes.has(rowCode(row)));
    const feeCodes = [...new Set(feeDedupe.rows.map(rowCode).filter(Boolean))];
    const preflightCodes = new Set([...studentCodes, ...feeCodes]);
    setStudentRows(studentDedupe.rows);
    setMatchedFeeRows(matched);
    setSheetSummaries(summarizeFeeRowsBySheet(feeDedupe.rows));
    setUnmatchedStCodes([]);
    setDuplicateStudents(studentDedupe.conflicts.length);
    setDuplicateFees(feeDedupe.conflicts.length);
    setConflicts([
      ...studentDedupe.conflicts.map((conflict) => ({ ...conflict, kind: "DUPLICATE_ST_CODE" })),
      ...feeDedupe.conflicts.map((conflict) => ({ ...conflict, kind: "DUPLICATE_FEE" })),
      ...unmatched.map((row) => ({
        stCode: rowCode(row),
        rowNumber: Number(row.__row ?? 0),
        primaryName: String(row.St_Name ?? row.stName ?? ""),
        conflictingName: String(row.St_Name_cr ?? ""),
        kind: "UNMATCHED_FEE"
      }))
    ]);
    setPreflight(null);
    try {
      const result = await postJson<Preflight & { ok: boolean }>("/api/import/session/preflight", {
        mode: selectedMode,
        stCodes: [...preflightCodes],
        feeOnly,
        feeCodes,
        matchedFeeRows: matched.length,
        skippedFeeRows: unmatched.length,
        duplicateStudents: studentDedupe.conflicts.length
      });
      setPreflight(result);
      setUnmatchedStCodes(result.unmatchedFeeCodes ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "PREFLIGHT_FAILED");
    }
  }

  async function handleFile(selected: File) {
    setFile(selected);
    setParsed(null);
    setSummary(null);
    setError("");
    setStage(0);
    setStudentsDone(0);
    setFeesDone(0);
    setStats(emptyStats);
    setConflicts([]);
    setPreflight(null);
    setStudentRows([]);
    setMatchedFeeRows([]);
    setSheetSummaries([]);
    setUnmatchedStCodes([]);
    try {
      const result = await parseWorkbook(selected);
      if (!result.studentSheet && !result.feeRows.length) {
        throw new Error("No student master or payment-list sheet could be detected in this workbook.");
      }
      // SYNC replaces every student missing from the workbook; that is never
      // safe for a fee-only daily payment list.
      const activeMode: "UPSERT" | "SYNC" = result.studentSheet ? mode : "UPSERT";
      if (activeMode !== mode) {
        setMode("UPSERT");
        setConfirmSync(false);
      }
      setParsed(result);
      setStage(1);
      await runPreflight(result, activeMode);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "FILE_READ_FAILED");
      setStage(-1);
    }
  }

  async function startImport() {
    if (!parsed || !preflight) return;
    if (mode === "SYNC" && !confirmSync) return;
    cancelledRef.current = false;
    pausedRef.current = false;
    setPaused(false);
    setBusy(true);
    setError("");
    setSummary(null);
    const startedAt = Date.now();
    try {
      const session = await postJson<{ ok: boolean; sessionId: string }>("/api/import/session/start", {
        fileName: file?.name || "import.xlsx",
        mode,
        studentRows: studentRows.length,
        feeRows: matchedFeeRows.length,
        skippedFeeRows: preflight.skippedFeeRows,
        reconcileExisting,
        preflight
      });
      sessionRef.current = session.sessionId;

      if (studentRows.length) {
        setStage(1);
        for (let index = 0; index < studentRows.length; index += STUDENT_CHUNK) {
          if (cancelledRef.current) return;
          while (pausedRef.current && !cancelledRef.current) await sleep(250);
          const batch = studentRows.slice(index, index + STUDENT_CHUNK);
          const batchStart = Number(batch[0]?.__row ?? index + 2);
          const batchEnd = Number(batch[batch.length - 1]?.__row ?? index + batch.length + 1);
          const result = await postJson<{ inserted?: number; updated?: number; skipped?: number; duplicatesMerged?: number; conflicts?: number }>("/api/import/students/chunk", {
            sessionId: session.sessionId,
            rows: batch,
            conflicts: conflicts.filter((conflict) => conflict.kind === "DUPLICATE_ST_CODE" && Number(conflict.rowNumber) >= batchStart && Number(conflict.rowNumber) <= batchEnd)
          });
          setStudentsDone(Math.min(studentRows.length, index + batch.length));
          setStats((current) => ({
            ...current,
            inserted: current.inserted + (result.inserted ?? 0),
            updated: current.updated + (result.updated ?? 0),
            skipped: current.skipped + (result.skipped ?? 0),
            duplicatesMerged: current.duplicatesMerged + (result.duplicatesMerged ?? 0),
            conflicts: current.conflicts + (result.conflicts ?? 0)
          }));
        }
      }

      if (matchedFeeRows.length) {
        setStage(2);
        for (let index = 0; index < matchedFeeRows.length; index += FEE_CHUNK) {
          if (cancelledRef.current) return;
          while (pausedRef.current && !cancelledRef.current) await sleep(250);
          const batch = matchedFeeRows.slice(index, index + FEE_CHUNK);
          const result = await postJson<{ inserted?: number; updated?: number; skipped?: number; matchedFees?: number; duplicatesMerged?: number; warnings?: number; unmatchedStCodes?: string[]; reconciledPlanPayments?: number }>("/api/import/fees/chunk", {
            sessionId: session.sessionId,
            reconcileExisting,
            rows: batch
          });
          if (result.unmatchedStCodes?.length) {
            setUnmatchedStCodes((current) => [...new Set([...current, ...(result.unmatchedStCodes ?? [])])]);
          }
          setFeesDone(Math.min(matchedFeeRows.length, index + batch.length));
          setStats((current) => ({
            ...current,
            skipped: current.skipped + (result.skipped ?? 0),
            matchedFees: current.matchedFees + (result.matchedFees ?? 0),
            duplicatesMerged: current.duplicatesMerged + (result.duplicatesMerged ?? 0),
            warnings: current.warnings + (result.warnings ?? 0)
          }));
        }
      }

      if (cancelledRef.current) return;
      setStage(3);
      const elapsed = Math.max(1, Date.now() - startedAt) / 1000;
      setSpeed(Math.round(doneRows / elapsed));
      setEta(`${Math.max(0, Math.ceil((totalRows - doneRows) / Math.max(1, doneRows / elapsed)))}s`);
      const finalize = await postJson<{ ok: boolean; summary: Record<string, unknown> }>("/api/import/session/finalize", { sessionId: session.sessionId });
      setSummary(finalize.summary);
      setStage(4);
      setSpeed(Math.round(totalRows / Math.max(1, (Date.now() - startedAt) / 1000)));
      setEta("0s");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "IMPORT_FAILED");
    } finally {
      setBusy(false);
    }
  }

  async function cancelImport() {
    cancelledRef.current = true;
    pausedRef.current = false;
    setPaused(false);
    if (sessionRef.current) await postJson("/api/import/session/finalize", { sessionId: sessionRef.current, cancel: true }).catch(() => undefined);
    setBusy(false);
    setError("Import cancelled. Completed chunks remain saved and can be resumed with a new run.");
  }

  async function downloadTemplate() {
    const XLSX = await import("xlsx");
    const workbook = XLSX.utils.book_new();
    const studentHeaders = ["St_Code", "St_Name", "D_O_B", "Sex", "St_Father", "Address", "Ph_no", "Qualification", "Form_no", "D_O_A", "Course"];
    const feeHeaders = ["St_Code", "St_Name_cr", "St_Name", "Course", "Amt_Paid", "MR_No", "D_O_P"];
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([studentHeaders, ["21919", "RAJDEEP DEY_21919", "01/01/2005", "M", "FATHER NAME", "VILLAGE, POST, DIST", "9876543210", "HSC", "F1", "01/04/2025", "SM-III"]]), "Student Data");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([feeHeaders, ["21919", "RAJDEEP DEY", "RAJDEEP DEY_21919", "SM-III", 5000, "1", "01/04/2025"]]), "Fees 01.04.25 to 17.11.26");
    XLSX.writeFile(workbook, "RCLD_Standard_Import_Template.xlsx");
  }

  return (
    <div className="import-center">
      <div className="erp-card">
        <div className="erp-card-head">
          <div>
            <h2>Student &amp; Payment Excel Import</h2>
            <p>Import the 2-sheet student master template or the daily <strong>STUDENT PAYMENT LIST</strong> workbook. Header rows are detected automatically, every payment sheet is read, and fee rows are matched to existing students by St_Code.</p>
          </div>
          <button type="button" className="secondary-action" onClick={downloadTemplate}>Download Standard Excel Template</button>
        </div>
        <div className="import-upload-row">
          <input type="file" accept=".xlsx,.xls,.csv" onChange={(event) => { const selected = event.target.files?.[0]; if (selected) void handleFile(selected); }} />
          <label className="import-mode">
            <span>Import mode</span>
            <select value={mode} onChange={(event) => { const next = event.target.value as "UPSERT" | "SYNC"; setMode(next); setConfirmSync(false); if (parsed) void runPreflight(parsed, next); }}>
              <option value="UPSERT">Standard Upsert</option>
              <option value="SYNC" disabled={Boolean(parsed && studentRows.length === 0)}>Exact Replace / Sync (delete stale records)</option>
            </select>
          </label>
          <label className="import-confirm">
            <input type="checkbox" checked={reconcileExisting} onChange={(event) => setReconcileExisting(event.target.checked)} />
            Reconcile existing receipts (including manually entered ones)
          </label>
          {mode === "SYNC" && (
            <label className="import-confirm">
              <input type="checkbox" checked={confirmSync} onChange={(event) => setConfirmSync(event.target.checked)} />
              I understand this will delete stale students and old imported fees not present in this file.
            </label>
          )}
        </div>
        {parsed && (
          <>
            <div className="import-detected">
              {parsed.studentSheet ? (
                <span className="status-pill ok">Students: {parsed.studentSheet} ({formatNumber(studentRows.length)} unique)</span>
              ) : (
                <span className="status-pill">Fee-only workbook (no student master)</span>
              )}
              {(parsed.feeSheets ?? (parsed.feeSheet ? [parsed.feeSheet] : [])).length ? (
                <span className="status-pill ok">
                  Payment sheets: {(parsed.feeSheets ?? [parsed.feeSheet]).filter(Boolean).join(", ")} ({formatNumber(matchedFeeRows.length)} rows)
                </span>
              ) : (
                <span className="status-pill bad">No payment sheet detected</span>
              )}
              <span className="status-pill">Duplicate stCodes merged: {formatNumber(duplicateStudents)}</span>
              <span className="status-pill">Duplicate fees merged: {formatNumber(duplicateFees)}</span>
              <span className="status-pill">Unmatched fees skipped: {formatNumber(preflight?.skippedFeeRows ?? 0)}</span>
            </div>
            {preflight && (
              <div className="import-detected">
                {preflight.feeOnly ? (
                  <>
                    <span className="status-pill ok">{formatNumber(preflight.matchedFeeCodes ?? 0)} St_Codes matched to existing students</span>
                    <span className={preflight.unmatchedFeeCodes?.length ? "status-pill bad" : "status-pill ok"}>
                      {formatNumber(preflight.unmatchedFeeCodes?.length ?? 0)} St_Codes not found (their rows will be skipped)
                    </span>
                  </>
                ) : (
                  <>
                    <span className="status-pill ok">{formatNumber(preflight.existingStudents)} existing students updated</span>
                    <span className="status-pill ok">{formatNumber(preflight.newStudents)} new students added</span>
                    {mode === "SYNC" && <span className="status-pill bad">{formatNumber(preflight.staleStudents)} stale students to remove</span>}
                    {mode === "SYNC" && <span className="status-pill bad">{formatNumber(preflight.staleFees)} old fee payments to remove</span>}
                  </>
                )}
              </div>
            )}
            {sheetSummaries.length > 0 && (
              <div className="import-sheet-preview">
                <h3>Pre-commit sheet preview</h3>
                <div className="student-table-wrap">
                  <table className="student-table">
                    <thead>
                      <tr>
                        <th>Sheet</th>
                        <th>Receipts</th>
                        <th>Admission</th>
                        <th>Installment</th>
                        <th>Lab</th>
                        <th>Registration</th>
                        <th>Other extras</th>
                        <th>Total</th>
                        <th>Flags</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheetSummaries.map((sheet) => (
                        <tr key={sheet.sheet}>
                          <td>{sheet.sheet}</td>
                          <td>{formatNumber(sheet.receipts)}</td>
                          <td>{formatNumber(sheet.admission)}</td>
                          <td>{formatNumber(sheet.installment)}</td>
                          <td>{formatNumber(sheet.lab)}</td>
                          <td>{formatNumber(sheet.registration)}</td>
                          <td>{formatNumber(sheet.otherExtras)}</td>
                          <td><b>{formatNumber(sheet.total)}</b></td>
                          <td><small>{sheet.flags.length ? sheet.flags.join(", ") : "—"}</small></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
        <div className="import-actions">
          <button type="button" className="primary-action" disabled={!parsed || !preflight || busy || (mode === "SYNC" && !confirmSync)} onClick={() => void startImport()}>Start Import</button>
          {busy && <button type="button" className="secondary-action" onClick={() => { pausedRef.current = !pausedRef.current; setPaused(pausedRef.current); }}>{paused ? "Resume" : "Pause"}</button>}
          {busy && <button type="button" className="danger-action" onClick={() => void cancelImport()}>Cancel</button>}
        </div>
        {error && <p className="form-error">{error}</p>}
      </div>

      {(stage >= 0 || summary) && (
        <div className="erp-card import-progress-card">
          <h2>Import Progress</h2>
          <ol className="import-stepper">
            {STAGES.map((label, index) => (
              <li key={label} className={index === stage ? "active" : index < stage || stage === 4 ? "done" : ""}><span>{index + 1}</span>{label}</li>
            ))}
          </ol>
          <div className="progress-track"><div className="progress-fill" style={{ width: `${percent}%` }} /></div>
          <div className="progress-meta">
            <strong>{percent}%</strong>
            <span>{formatNumber(studentsDone)} / {formatNumber(studentRows.length)} students</span>
            <span>{formatNumber(feesDone)} / {formatNumber(matchedFeeRows.length)} matched fee rows</span>
            <span>{formatNumber(speed)} rows/sec</span>
            <span>ETA {eta}</span>
          </div>
          <div className="stat-grid">
            <div><span>Inserted</span><strong>{formatNumber(stats.inserted)}</strong></div>
            <div><span>Updated</span><strong>{formatNumber(stats.updated)}</strong></div>
            <div><span>Skipped unchanged</span><strong>{formatNumber(stats.skipped)}</strong></div>
            <div><span>Duplicates merged</span><strong>{formatNumber(stats.duplicatesMerged)}</strong></div>
            <div><span>Matched fees</span><strong>{formatNumber(stats.matchedFees)}</strong></div>
            <div><span>Unmatched fees skipped</span><strong>{formatNumber(Number(summary?.unmatchedSkipped ?? preflight?.skippedFeeRows ?? 0))}</strong></div>
            <div><span>Warnings</span><strong>{formatNumber(stats.warnings)}</strong></div>
          </div>
          {summary && (
            <div className="import-summary">
              <h3>Import complete</h3>
              <p>
                Skipped {formatNumber(Number(summary?.unmatchedSkipped ?? 0))} fee rows without a matching student St_Code.
                {reconcileExisting ? " Existing receipts (including manual entries) were reconciled in place." : ""}
              </p>
              {unmatchedStCodes.length > 0 && (
                <p>
                  <strong>Unmatched St_Codes:</strong> {unmatchedStCodes.join(", ")}
                </p>
              )}
              {mode === "SYNC" && (
                <p>
                  Removed {formatNumber(Number(summary?.removedStale ?? 0))} stale students, {formatNumber(Number(summary?.removedStaleFees ?? 0))} old imported fees, and {formatNumber(Number(summary?.removedStaleDependents ?? 0))} dependent records.
                </p>
              )}
              <div className="import-summary-links">
                <Link className="primary-action" href="/students">View imported students</Link>
                <Link className="secondary-action" href="/dashboard?tab=audit">Inspect conflicts on Dashboard</Link>
                <button type="button" className="secondary-action" onClick={() => downloadCsv("import-warnings.csv", conflicts as Array<Record<string, unknown>>)}>Download warning CSV</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
