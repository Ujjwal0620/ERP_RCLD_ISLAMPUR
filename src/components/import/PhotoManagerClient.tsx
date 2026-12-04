"use client";

import { useRef, useState } from "react";

type PhotoResult = { filename: string; status: "MATCHED" | "UNMATCHED" | "FAILED"; stCode: string | null; photoUrl: string | null; message: string };
type Summary = { total: number; matched: number; unmatched: number; failed: number };
const BATCH = 15;

export default function PhotoManagerClient() {
  const [queue, setQueue] = useState<File[]>([]);
  const [results, setResults] = useState<PhotoResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [assignCode, setAssignCode] = useState<Record<string, string>>({});
  const filesRef = useRef(new Map<string, File>());

  const summary: Summary = {
    total: results.length,
    matched: results.filter((result) => result.status === "MATCHED").length,
    unmatched: results.filter((result) => result.status === "UNMATCHED").length,
    failed: results.filter((result) => result.status === "FAILED").length
  };

  function addFiles(incoming: File[]) {
    const accepted = incoming.filter((file) => /\.(jpe?g|png|webp)$/i.test(file.name));
    for (const file of accepted) filesRef.current.set(file.name, file);
    setQueue((current) => [...current, ...accepted]);
    setToast(`${accepted.length} photo(s) queued`);
  }

  async function expandZip(file: File): Promise<File[]> {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const expanded: File[] = [];
    for (const entry of Object.values(zip.files)) {
      if (entry.dir || !/\.(jpe?g|png|webp)$/i.test(entry.name)) continue;
      const data = await entry.async("uint8array");
      const name = entry.name.split("/").pop() || entry.name;
      const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
      expanded.push(new File([buffer], name, { type: file.type || "image/jpeg" }));
    }
    return expanded;
  }

  async function handleInput(files: FileList | null, zip = false) {
    if (!files) return;
    setError("");
    try {
      if (zip) {
        for (const file of Array.from(files)) if (/\.zip$/i.test(file.name)) addFiles(await expandZip(file));
      } else {
        addFiles(Array.from(files));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ZIP_EXPANSION_FAILED");
    }
  }

  async function uploadBatch(batch: File[]): Promise<PhotoResult[]> {
    const formData = new FormData();
    for (const file of batch) formData.append("files", file, file.name);
    const response = await fetch("/api/import/photos/chunk", { method: "POST", body: formData });
    const data = await response.json().catch(() => ({})) as { ok?: boolean; results?: PhotoResult[]; error?: string };
    if (!response.ok || !data.ok) throw new Error(data.error || "PHOTO_UPLOAD_FAILED");
    return data.results ?? [];
  }

  async function uploadAll() {
    if (!queue.length) return;
    setBusy(true);
    setError("");
    setResults([]);
    const collected: PhotoResult[] = [];
    try {
      for (let index = 0; index < queue.length; index += BATCH) {
        const batch = queue.slice(index, index + BATCH);
        const batchResults = await uploadBatch(batch);
        collected.push(...batchResults);
        setResults([...collected]);
      }
      setToast(`${summary.matched} photo(s) linked successfully`);
      setQueue([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "UPLOAD_FAILED");
    } finally {
      setBusy(false);
    }
  }

  async function assign(filename: string) {
    const code = String(assignCode[filename] ?? "").replace(/[^0-9A-Za-z/-]/g, "");
    const original = filesRef.current.get(filename);
    if (!code || !original) return;
    const ext = filename.includes(".") ? filename.split(".").pop() : "jpg";
    const renamed = new File([original], `${code}.${ext}`, { type: original.type });
    try {
      const batchResults = await uploadBatch([renamed]);
      setResults((current) => current.map((result) => result.filename === filename ? batchResults[0] : result));
      setToast(batchResults[0]?.status === "MATCHED" ? `Assigned ${filename} to ${code}` : "Assignment failed");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ASSIGN_FAILED");
    }
  }

  return (
    <div className="photo-manager">
      <div className="erp-card">
        <div className="erp-card-head">
          <div>
            <h2>Bulk Photo Manager</h2>
            <p>Drop images, select a folder, or upload a ZIP. Filenames like 21919.jpg, Name_21919.png or ST_21919.jpeg map automatically by registration number.</p>
          </div>
          <span className="status-pill">{queue.length} queued</span>
        </div>
        <div className="photo-drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); addFiles(Array.from(event.dataTransfer.files)); }}>
          <strong>Drop photos here</strong>
          <span>JPG, PNG, WEBP or a ZIP archive — max 15 images per batch</span>
          <div className="photo-inputs">
            <label className="secondary-action">Choose images<input type="file" multiple accept=".jpg,.jpeg,.png,.webp" hidden onChange={(event) => void handleInput(event.target.files)} /></label>
            <label className="secondary-action">Choose folder<input type="file" multiple hidden {...{ webkitdirectory: "" }} onChange={(event) => void handleInput(event.target.files)} /></label>
            <label className="secondary-action">Choose ZIP<input type="file" accept=".zip" hidden onChange={(event) => void handleInput(event.target.files, true)} /></label>
          </div>
        </div>
        <div className="import-actions">
          <button type="button" className="primary-action" disabled={!queue.length || busy} onClick={() => void uploadAll()}>Upload {queue.length} photo(s)</button>
          {busy && <span className="status-pill">Processing…</span>}
        </div>
        {error && <p className="form-error">{error}</p>}
        {toast && <p className="toast-message">{toast}</p>}
      </div>

      {results.length > 0 && (
        <div className="erp-card">
          <h2>Photo import results</h2>
          <div className="stat-grid">
            <div><span>Total</span><strong>{summary.total}</strong></div>
            <div><span>Mapped & linked</span><strong>{summary.matched}</strong></div>
            <div><span>Unmatched</span><strong>{summary.unmatched}</strong></div>
            <div><span>Failed</span><strong>{summary.failed}</strong></div>
          </div>
          <table className="student-table">
            <thead><tr><th>Preview</th><th>Filename</th><th>Registration No.</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {results.map((result) => (
                <tr key={`${result.filename}-${result.stCode ?? ""}`}>
                  <td>{result.photoUrl ? <img className="photo-thumb" src={result.photoUrl} alt={result.filename} /> : "—"}</td>
                  <td>{result.filename}</td>
                  <td>{result.stCode || "—"}</td>
                  <td><span className={`status-pill ${result.status === "MATCHED" ? "ok" : result.status === "UNMATCHED" ? "warn" : "bad"}`}>{result.status}</span></td>
                  <td>{result.status !== "MATCHED" && (
                    <span className="inline-assign">
                      <input value={assignCode[result.filename] ?? ""} placeholder="New registration no." onChange={(event) => setAssignCode((current) => ({ ...current, [result.filename]: event.target.value }))} />
                      <button type="button" className="secondary-action" onClick={() => void assign(result.filename)}>Assign</button>
                    </span>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
