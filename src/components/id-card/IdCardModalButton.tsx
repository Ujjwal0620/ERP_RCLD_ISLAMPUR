"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { TEMPLATES, downloadCanvas, openPrintView, recommendTemplate, renderIdCard, safeName, templateByName, type IdCardStudent } from "@/lib/id-card-engine";

type Props = { student: IdCardStudent; label?: string; className?: string; onDownloaded?: () => void };

export default function IdCardModalButton({ student, label = "Preview ID Card", className = "secondary-action", onDownloaded }: Props) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(student);
  const initial = useMemo(() => templateByName(student.templateName) || recommendTemplate(student.course, student.courseCode), [student.templateName, student.course, student.courseCode]);
  const [chosen, setChosen] = useState(initial.filename);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const template = TEMPLATES.find(item => item.filename === chosen) || initial;

  useEffect(() => {
    if (!open) return;
    setCurrent(student);
    setChosen((student.templateName ? templateByName(student.templateName) : null)?.filename || recommendTemplate(student.course, student.courseCode).filename);
  }, [open, student]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    let cancelled = false;
    setStatus(`Rendering ${template.name}…`);
    renderIdCard(canvasRef.current, current, template)
      .then(() => { if (!cancelled) setStatus(`Preview ready · ${template.width * 2} × ${template.height * 2} px`); })
      .catch(() => { if (!cancelled) setStatus("The card could not be rendered. Check the template asset."); });
    return () => { cancelled = true; };
  }, [open, current, template]);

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
      onDownloaded?.();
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

  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
    {open && <div className="id-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="id-modal" role="dialog" aria-modal="true" aria-label={`ID Card preview for ${current.name}`}>
        <div className="id-modal-heading"><div><span className="eyebrow">STUDENT IDENTITY / PREVIEW</span><h2>{current.name}</h2><p>{current.course} · {current.regnNo || current.registration}</p></div><button type="button" className="id-modal-close" onClick={() => setOpen(false)} aria-label="Close">×</button></div>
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
      </div>
    </div>}
  </>;
}
