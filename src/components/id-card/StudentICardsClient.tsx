"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import IdCardModalButton from "@/components/id-card/IdCardModalButton";
import { downloadCanvas, photoProxyUrl, recommendTemplate, renderIdCard, safeName, type IdCardStudent } from "@/lib/id-card-engine";

export default function StudentICardsClient({ students }: { students: IdCardStudent[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"All" | "Diploma" | "Coding for Kids">("All");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const visible = useMemo(() => students.filter(student => tab === "All" || recommendTemplate(student.course, student.courseCode).category === tab), [students, tab]);

  function toggle(id: string) {
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  async function downloadSelected() {
    const targets = visible.filter(student => selected.includes(student.id));
    if (!targets.length || busy) return;
    setBusy(true);
    setStatus(`Assigning ID numbers and downloading ${targets.length} card${targets.length === 1 ? "" : "s"}…`);
    let done = 0;
    let failed = 0;
    for (const student of targets) {
      try {
        const template = recommendTemplate(student.course, student.courseCode);
        const response = await fetch(`/api/students/${encodeURIComponent(student.id)}/icard-number`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "download", templateName: template.filename, cardCategory: template.category })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Issue failed.");
        const next = { ...student, idCardNumber: data.idCardNumber, isIdDownloaded: true };
        const canvas = document.createElement("canvas");
        await renderIdCard(canvas, next, template);
        const category = template.category === "Diploma" ? "Diploma" : "Coding for Kids";
        downloadCanvas(canvas, `${next.regnNo || next.registration}_${safeName(next.name)}_${category}_ID_Card.jpg`);
        done++;
        await new Promise(resolve => setTimeout(resolve, 180));
      } catch {
        failed++;
      }
    }
    setStatus(`${done} JPG card${done === 1 ? "" : "s"} downloaded${failed ? ` · ${failed} failed` : ""}.`);
    setBusy(false);
    router.refresh();
  }

  return <section>
    <div className="page-heading"><div><span className="eyebrow">STUDENT IDENTITY</span><h1>Student I-Cards</h1><p>Preview, print and download CR80 identity cards in the correct diploma or Coding for Kids layout.</p></div></div>
    <div className="id-category-tabs"><button type="button" className={tab === "All" ? "active" : ""} onClick={() => { setTab("All"); setSelected([]); }}>All students</button><button type="button" className={tab === "Diploma" ? "active" : ""} onClick={() => { setTab("Diploma"); setSelected([]); }}>Diploma ID Cards</button><button type="button" className={tab === "Coding for Kids" ? "active" : ""} onClick={() => { setTab("Coding for Kids"); setSelected([]); }}>Coding for Kids ID Cards</button></div>
    <div className="student-actions"><button type="button" className="primary-action" disabled={busy || !selected.length} onClick={downloadSelected}>{busy ? "Downloading…" : `Download selected JPGs (${selected.length})`}</button><span className="student-page-info">Select students, then issue and download their permanent cards.</span></div>
    {status && <div className="notice-panel"><b>ID card generation</b><p>{status}</p></div>}
    <div className="student-table-wrap"><table className="student-table"><thead><tr><th><input type="checkbox" aria-label="Select all visible students" checked={visible.length > 0 && selected.length === visible.length} onChange={event => setSelected(event.target.checked ? visible.map(student => student.id) : [])}/></th><th>Student</th><th>Registration</th><th>Course / category</th><th>ID status</th><th>Actions</th></tr></thead><tbody>{visible.map(student => {
      const template = recommendTemplate(student.course, student.courseCode);
      return <tr key={student.id}><td><input type="checkbox" aria-label={`Select ${student.name}`} checked={selected.includes(student.id)} onChange={() => toggle(student.id)}/></td><td><div className="student-cell-identity"><img src={photoProxyUrl(student)} alt="" width="36" height="36"/><span><b>{student.name}</b><small>{student.fatherName}</small></span></div></td><td>{student.regnNo || student.registration}</td><td><b>{student.course}</b><small>{template.category}</small></td><td>{student.isIdDownloaded ? <span className="id-downloaded-badge">ID Downloaded · {student.idCardNumber || "Issued"}</span> : <span className="student-status">Not downloaded</span>}</td><td><IdCardModalButton student={student} label="Preview / Print / Download" className="table-link" onDownloaded={() => router.refresh()}/></td></tr>;
    })}</tbody></table></div>
  </section>;
}
