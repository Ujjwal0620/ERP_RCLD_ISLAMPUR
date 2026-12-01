"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { TEMPLATES, downloadCanvas, openPrintView, recommendTemplate, renderIdCard, safeName, templateByName, type IdCardStudent } from "@/lib/id-card-engine";

export default function StudentICardRenderer({ student }: { student: IdCardStudent }) {
  const initial = useMemo(() => templateByName(student.templateName) || recommendTemplate(student.course, student.courseCode), [student.templateName, student.course, student.courseCode]);
  const [current, setCurrent] = useState(student);
  const [chosen, setChosen] = useState(initial.filename);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const template = TEMPLATES.find(item => item.filename === chosen) || initial;

  useEffect(() => {
    if (!canvasRef.current) return;
    let cancelled = false;
    setStatus(`Rendering ${template.name}…`);
    renderIdCard(canvasRef.current, current, template)
      .then(() => { if (!cancelled) setStatus(`Preview ready · ${template.width * 2} × ${template.height * 2} px`); })
      .catch(() => { if (!cancelled) setStatus("The card could not be rendered. Check the template asset."); });
    return () => { cancelled = true; };
  }, [current, template]);

  async function download() {
    if (!canvasRef.current || busy) return;
    setBusy(true);
    setStatus("Assigning permanent ID number…");
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(current.id)}/icard-number`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "download", templateName: template.filename, cardCategory: template.category })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to issue the ID card.");
      const next = { ...current, idCardNumber: data.idCardNumber, isIdDownloaded: true };
      setCurrent(next);
      await renderIdCard(canvasRef.current, next, template);
      const category = template.category === "Diploma" ? "Diploma" : "Coding for Kids";
      downloadCanvas(canvasRef.current, `${next.regnNo || next.registration}_${safeName(next.name)}_${category}_ID_Card.jpg`);
      setStatus(`Downloaded · ${data.idCardNumber} · logged to ID card issue register`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to download the ID card.");
    } finally {
      setBusy(false);
    }
  }

  async function print() {
    if (!canvasRef.current || busy) return;
    setBusy(true);
    try {
      await renderIdCard(canvasRef.current, current, template);
      if (!openPrintView(canvasRef.current, current, template)) setStatus("Allow pop-ups to open the print view.");
    } catch {
      setStatus("The card could not be rendered for printing.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="id-card-workspace">
    <div className="page-heading"><div><span className="eyebrow">STUDENT IDENTITY</span><h1>ID Card Preview</h1><p>{current.name} · {current.course}{current.idCardNumber ? ` · ${current.idCardNumber}` : ""}</p></div></div>
    {current.isIdDownloaded && <div className="id-downloaded-badge">ID Downloaded · {current.idCardNumber || "Issued"}</div>}
    <div className="id-modal-body">
      <div className="id-template-picker">
        <h3>Template</h3>
        <div className="id-template-group"><h4>Diploma Template</h4><div className="id-template-grid">{TEMPLATES.filter(item => item.category === "Diploma").map(item => <button key={item.key} type="button" className={"id-template-thumb" + (chosen === item.filename ? " active" : "")} onClick={() => setChosen(item.filename)}><img src={`/api/icard-templates/${encodeURIComponent(item.filename)}`} alt={item.name}/><span>{item.name}</span></button>)}</div></div>
        <div className="id-template-group"><h4>Coding for Kids / Robotics / School Templates</h4><div className="id-template-grid">{TEMPLATES.filter(item => item.category === "Coding for Kids").map(item => <button key={item.key} type="button" className={"id-template-thumb" + (chosen === item.filename ? " active" : "")} onClick={() => setChosen(item.filename)}><img src={`/api/icard-templates/${encodeURIComponent(item.filename)}`} alt={item.name}/><span>{item.name}</span></button>)}</div></div>
      </div>
      <div className="id-preview-pane">
        <div className="id-canvas-wrap"><canvas ref={canvasRef}/></div>
        <p className="id-preview-status">{status}</p>
        <div className="id-modal-actions">
          <button type="button" className="primary-action" disabled={busy} onClick={download}>{busy ? "Assigning ID / Downloading…" : "Download ID Card (JPG)"}</button>
          <button type="button" className="secondary-action" disabled={busy} onClick={print}>{template.category === "Diploma" ? "Print Diploma ID Card" : "Print Coding for Kids ID Card"}</button>
        </div>
      </div>
    </div>
  </section>;
}
