"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatINR } from "@/lib/format";

export type CourseRow = {
  id: string;
  code: string;
  name: string;
  category: string;
  durationMonths: number;
  classesPerWeek: number;
  feeRupees: number | null;
  admissionFeeRupees: number;
  registrationFeeRupees: number;
  idCardFeeRupees: number;
  labChargeRupees: number;
  otherChargeRupees: number;
  installmentCount: number;
  installmentAmountRupees: number;
  durationLabel: string;
  requiredSkills: string[];
  active: boolean;
};

type FormState = {
  code: string;
  name: string;
  category: string;
  durationMonths: number;
  classesPerWeek: number;
  feeRupees: number;
  admissionFeeRupees: number;
  registrationFeeRupees: number;
  idCardFeeRupees: number;
  labChargeRupees: number;
  otherChargeRupees: number;
  installmentCount: number;
  installmentAmountRupees: number;
  durationLabel: string;
  skills: string;
};

const blank: FormState = {
  code: "", name: "", category: "Diploma", durationMonths: 6, classesPerWeek: 3,
  feeRupees: 0, admissionFeeRupees: 0, registrationFeeRupees: 0, idCardFeeRupees: 0,
  labChargeRupees: 0, otherChargeRupees: 0, installmentCount: 0, installmentAmountRupees: 0,
  durationLabel: "", skills: ""
};

export default function CourseCatalogManager({ courses }: { courses: CourseRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function edit(course: CourseRow) {
    setEditing(course.id);
    setForm({
      code: course.code,
      name: course.name,
      category: course.category,
      durationMonths: course.durationMonths,
      classesPerWeek: course.classesPerWeek,
      feeRupees: course.feeRupees ?? 0,
      admissionFeeRupees: course.admissionFeeRupees,
      registrationFeeRupees: course.registrationFeeRupees,
      idCardFeeRupees: course.idCardFeeRupees,
      labChargeRupees: course.labChargeRupees,
      otherChargeRupees: course.otherChargeRupees,
      installmentCount: course.installmentCount,
      installmentAmountRupees: course.installmentAmountRupees,
      durationLabel: course.durationLabel,
      skills: course.requiredSkills.join(", ")
    });
    setMessage("");
    setOpen(true);
  }

  function create() {
    setEditing(null);
    setForm(blank);
    setMessage("");
    setOpen(true);
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const payload = {
        name: form.name,
        category: form.category,
        durationMonths: form.durationMonths,
        classesPerWeek: form.classesPerWeek,
        totalFeeRupees: form.feeRupees,
        admissionFeeRupees: form.admissionFeeRupees,
        registrationFeeRupees: form.registrationFeeRupees,
        idCardFeeRupees: form.idCardFeeRupees,
        labChargeRupees: form.labChargeRupees,
        otherChargeRupees: form.otherChargeRupees,
        installmentCount: form.installmentCount,
        installmentAmountRupees: form.installmentAmountRupees,
        durationLabel: form.durationLabel,
        requiredSkills: form.skills.split(",").map((item) => item.trim()).filter(Boolean),
        aliases: []
      };
      const response = await fetch(editing ? `/api/courses/${editing}` : "/api/courses", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? payload : { ...payload, code: form.code })
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(data.error || "COURSE_SAVE_FAILED");
      setMessage("Course saved.");
      setOpen(false);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "COURSE_SAVE_FAILED");
    } finally {
      setBusy(false);
    }
  }

  async function archive(course: CourseRow) {
    if (!window.confirm(`Archive ${course.code}? Students keep their historical data.`)) return;
    const response = await fetch(`/api/courses/${course.id}`, { method: "DELETE" });
    if (response.ok) router.refresh();
  }

  return <section className="page-stack">
    <div className="erp-card">
      <div className="erp-card-head">
        <div><h2>Course Catalogue</h2><p>Fee defaults here immediately drive student fee plans and receipts.</p></div>
        <button type="button" className="primary-action" onClick={create}>Add Course</button>
      </div>
      {message && !open && <p className="toast-message">{message}</p>}
      <div className="student-table-wrap"><table className="student-table">
        <thead><tr><th>Code</th><th>Course</th><th>Category</th><th>Duration</th><th>Course fee</th><th>Extras</th><th>Installments</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{courses.map((course) => <tr key={course.id}>
          <td><span className="code-badge">{course.code}</span></td>
          <td><b>{course.name}</b></td>
          <td>{course.category}</td>
          <td className="tabular-nums">{course.durationMonths} mo · {course.classesPerWeek}/wk</td>
          <td className="tabular-nums">{course.feeRupees == null ? "Not set" : formatINR(course.feeRupees)}</td>
          <td className="tabular-nums">{formatINR(course.registrationFeeRupees + course.idCardFeeRupees + course.labChargeRupees + course.otherChargeRupees)}</td>
          <td className="tabular-nums">{course.installmentCount ? `${course.installmentCount} × ${formatINR(course.installmentAmountRupees)}` : "—"}</td>
          <td><span className={`status-pill ${course.active ? "ok" : "bad"}`}>{course.active ? "Active" : "Archived"}</span></td>
          <td><div className="id-row-action"><button type="button" className="table-link" onClick={() => edit(course)}>Edit</button>{course.active && <button type="button" className="table-link" onClick={() => void archive(course)}>Archive</button>}</div></td>
        </tr>)}</tbody>
      </table></div>
      {!courses.length && <p className="empty-copy">No courses yet. Add one or run the academic seed.</p>}
    </div>

    {open && <div className="id-modal-backdrop"><div className="id-modal">
      <div className="erp-card-head"><h3>{editing ? "Edit course" : "Add course"}</h3><button type="button" className="id-modal-close" onClick={() => setOpen(false)}>×</button></div>
      <div className="student-form-grid">
        <label>Code<input value={form.code} disabled={Boolean(editing)} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} /></label>
        <label>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>Category<input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} /></label>
        <label>Duration (months)<input type="number" min={1} value={form.durationMonths} onChange={(event) => setForm({ ...form, durationMonths: Number(event.target.value) })} /></label>
        <label>Classes per week<input type="number" min={1} max={7} value={form.classesPerWeek} onChange={(event) => setForm({ ...form, classesPerWeek: Number(event.target.value) })} /></label>
        <label>Course fee (₹)<input type="number" min={0} value={form.feeRupees} onChange={(event) => setForm({ ...form, feeRupees: Number(event.target.value) })} /></label>
        <label>Admission fee (₹)<input type="number" min={0} value={form.admissionFeeRupees} onChange={(event) => setForm({ ...form, admissionFeeRupees: Number(event.target.value) })} /></label>
        <label>Registration fee (₹)<input type="number" min={0} value={form.registrationFeeRupees} onChange={(event) => setForm({ ...form, registrationFeeRupees: Number(event.target.value) })} /></label>
        <label>ID card fee (₹)<input type="number" min={0} value={form.idCardFeeRupees} onChange={(event) => setForm({ ...form, idCardFeeRupees: Number(event.target.value) })} /></label>
        <label>Lab charge (₹)<input type="number" min={0} value={form.labChargeRupees} onChange={(event) => setForm({ ...form, labChargeRupees: Number(event.target.value) })} /></label>
        <label>Other charge (₹)<input type="number" min={0} value={form.otherChargeRupees} onChange={(event) => setForm({ ...form, otherChargeRupees: Number(event.target.value) })} /></label>
        <label>Installment count<input type="number" min={0} value={form.installmentCount} onChange={(event) => setForm({ ...form, installmentCount: Number(event.target.value) })} /></label>
        <label>Installment amount (₹)<input type="number" min={0} value={form.installmentAmountRupees} onChange={(event) => setForm({ ...form, installmentAmountRupees: Number(event.target.value) })} /></label>
        <label>Duration label<input value={form.durationLabel} placeholder="e.g. 6 months" onChange={(event) => setForm({ ...form, durationLabel: event.target.value })} /></label>
        <label className="form-full">Required skills (comma separated)<input value={form.skills} onChange={(event) => setForm({ ...form, skills: event.target.value })} /></label>
      </div>
      {message && <p className="form-error">{message}</p>}
      <div className="form-actions"><button type="button" className="primary-action" disabled={busy} onClick={() => void save()}>Save course</button><button type="button" className="secondary-action" onClick={() => setOpen(false)}>Cancel</button></div>
    </div></div>}
  </section>;
}
