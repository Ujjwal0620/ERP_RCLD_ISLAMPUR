"use client";
import { useMemo, useState } from "react";
import { ImagePlus, UploadCloud, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";

type UploadResult = { filename: string; code: string; status: "MATCHED" | "UNMATCHED" | "ERROR"; studentName?: string; message?: string };
type Summary = { total: number; matched: number; unmatched: number; errors: number };
export default function BulkStudentPhotoUpload() {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [results, setResults] = useState<UploadResult[]>([]);
  const [error, setError] = useState("");
  const totalSize = useMemo(() => files.reduce((sum, file) => sum + file.size, 0), [files]);
  async function upload() {
    if (!files.length || busy) return;
    setBusy(true); setError(""); setSummary(null); setResults([]);
    const body = new FormData();
    files.forEach(file => body.append("files", file));
    try {
      const response = await fetch("/api/students/bulk-photos", { method: "POST", body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Upload failed.");
      setSummary(data.summary); setResults(data.results);
    } catch (err) { setError(err instanceof Error ? err.message : "Upload failed."); }
    finally { setBusy(false); }
  }
  return <div className="bulk-photo-workspace">
    <div className="bulk-photo-drop">
      <div className="bulk-photo-icon"><ImagePlus size={24}/></div>
      <h2>Match student photos by student code</h2>
      <p>Select multiple images or an entire folder. Each image filename (without extension) must exactly match a student&apos;s registration/student code.</p>
      <label className="primary-action bulk-photo-select"><UploadCloud size={16}/> Choose photos / folder
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={event => {setFiles(Array.from(event.target.files || []));setSummary(null);setResults([]);}}/>
      </label>
      <div className="bulk-photo-example">Examples: <b>21634.jpeg</b> · <b>18991.jpg</b> · <b>RCLD-2026-0042.png</b></div>
      {files.length > 0 && <p className="bulk-photo-selected">{files.length} images selected · {(totalSize / 1024 / 1024).toFixed(1)} MB total</p>}
      <button className="primary-action" disabled={!files.length || busy} onClick={upload}>{busy ? "Uploading and matching…" : `Upload and match ${files.length || ""} photos`}</button>
      {error && <p className="bulk-photo-error"><XCircle size={15}/> {error}</p>}
    </div>
    {summary && <>
      <div className="bulk-photo-summary">
        <div><b>{summary.total}</b><span>Files checked</span></div><div><b>{summary.matched}</b><span>Matched & saved</span></div><div><b>{summary.unmatched}</b><span>No student match</span></div><div><b>{summary.errors}</b><span>Needs retry</span></div>
      </div>
      <div className="student-table-wrap"><table className="student-table"><thead><tr><th>Image filename</th><th>Student code</th><th>Student</th><th>Result</th><th>Details</th></tr></thead><tbody>{results.map((item,index)=><tr key={item.filename+index}><td><b>{item.filename}</b></td><td>{item.code || "—"}</td><td>{item.studentName || "—"}</td><td><span className={item.status==="MATCHED"?"photo-result-ok":"photo-result-warn"}>{item.status==="MATCHED"?<CheckCircle2 size={13}/>:<AlertTriangle size={13}/>} {item.status}</span></td><td>{item.message || "Photo saved by student code and linked to profile and ID card."}</td></tr>)}</tbody></table></div>
    </>}
  </div>;
}
