"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatINR } from "@/lib/format";
import SkillMultiSelect from "@/components/academics/SkillMultiSelect";
import ChipListInput from "@/components/academics/ChipListInput";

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
  description?: string;
  requiredSkills: string[];
  aliases?: string[];
  active: boolean;
  counts?: { subjects: number; syllabus: number; students: number; enrollments: number };
};

type FormState = {
  code: string; name: string; category: string; durationMonths: number; classesPerWeek: number;
  feeRupees: number; admissionFeeRupees: number; registrationFeeRupees: number; idCardFeeRupees: number;
  labChargeRupees: number; otherChargeRupees: number; installmentCount: number; installmentAmountRupees: number;
  durationLabel: string; description: string; requiredSkills: string[]; aliases: string[];
};

const blank: FormState = {
  code: "", name: "", category: "Diploma", durationMonths: 6, classesPerWeek: 3,
  feeRupees: 0, admissionFeeRupees: 0, registrationFeeRupees: 0, idCardFeeRupees: 0,
  labChargeRupees: 0, otherChargeRupees: 0, installmentCount: 0, installmentAmountRupees: 0,
  durationLabel: "", description: "", requiredSkills: [], aliases: []
};

const DEFAULT_SKILLS = ["Computer Basics", "MS Office", "Tally", "DTP", "Photoshop", "CorelDraw", "Internet", "Programming", "Web Design", "Hardware", "Networking", "Spoken English"];

export default function CourseCatalogManager({ courses }: { courses: CourseRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "archived">("all");

  const skillOptions = useMemo(() => Array.from(new Set([...DEFAULT_SKILLS, ...courses.flatMap((c) => c.requiredSkills || [])])).sort(), [courses]);
  const filtered = courses.filter((course) => {
    if (statusFilter === "active" && !course.active) return false;
    if (statusFilter === "archived" && course.active) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [course.code, course.name, course.category, ...(course.requiredSkills || []), ...(course.aliases || [])].join(" ").toLowerCase().includes(q);
  });
  const totalActive = courses.filter((c) => c.active).length;
  const totalSubjects = courses.reduce((sum, c) => sum + (c.counts?.subjects ?? 0), 0);
  const totalEnrollments = courses.reduce((sum, c) => sum + (c.counts?.enrollments ?? 0), 0);

  function edit(course: CourseRow) {
    setEditing(course.id);
    setForm({
      code: course.code, name: course.name, category: course.category, durationMonths: course.durationMonths, classesPerWeek: course.classesPerWeek,
      feeRupees: course.feeRupees ?? 0, admissionFeeRupees: course.admissionFeeRupees, registrationFeeRupees: course.registrationFeeRupees,
      idCardFeeRupees: course.idCardFeeRupees, labChargeRupees: course.labChargeRupees, otherChargeRupees: course.otherChargeRupees,
      installmentCount: course.installmentCount, installmentAmountRupees: course.installmentAmountRupees, durationLabel: course.durationLabel,
      description: course.description ?? "", requiredSkills: course.requiredSkills || [], aliases: course.aliases || []
    });
    setMessage("");
    setOpen(true);
  }

  function create() { setEditing(null); setForm(blank); setMessage(""); setOpen(true); }

  async function save() {
    setBusy(true); setMessage("");
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category.trim(),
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
        description: form.description,
        requiredSkills: form.requiredSkills,
        aliases: form.aliases,
      };
      const response = await fetch(editing ? `/api/courses/${editing}` : "/api/courses", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? payload : { ...payload, code: form.code.toUpperCase().trim() })
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(data.error || "COURSE_SAVE_FAILED");
      setMessage("Course saved. Existing student fee/payment records were not changed.");
      setOpen(false);
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "COURSE_SAVE_FAILED"); }
    finally { setBusy(false); }
  }

  async function archive(course: CourseRow) {
    const refs = course.counts;
    const refNote = refs ? `\n\nLinked records (kept safe): subjects ${refs.subjects}, syllabus ${refs.syllabus}, students ${refs.students}, active enrollments ${refs.enrollments}.` : "";
    if (!window.confirm(`Archive ${course.code}? This will NOT delete any data.${refNote}\n\nThe course will be hidden from active use but historical records remain intact.`)) return;
    const response = await fetch(`/api/courses/${course.id}`, { method: "DELETE" });
    const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (!response.ok || !data.ok) { setMessage(data.error || "Could not archive course."); return; }
    setMessage(`${course.code} archived. Historical data was preserved.`);
    router.refresh();
  }

  return <section className="page-stack">
    <div className="metric-grid">
      <div className="metric-card"><span>Total courses</span><b>{courses.length}</b></div>
      <div className="metric-card"><span>Active courses</span><b>{totalActive}</b></div>
      <div className="metric-card"><span>Linked subjects</span><b>{totalSubjects}</b></div>
      <div className="metric-card"><span>Active enrollments</span><b>{totalEnrollments}</b></div>
    </div>
    <div className="erp-card">
      <div className="erp-card-head">
        <div><h2>Course Catalogue</h2><p>Structured course master. No comma-separated inputs. Fee updates do not overwrite existing student fee/payment records.</p></div>
        <button type="button" className="primary-action" onClick={create}>Add Course</button>
      </div>
      <div className="filter-row">
        <input className="search-input" placeholder="Search code, name, category, skill..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "archived")}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>
      </div>
      {message && !open && <p className="toast-message">{message}</p>}
      <div className="student-table-wrap"><table className="student-table">
        <thead><tr><th>Code</th><th>Course</th><th>Category</th><th>Duration</th><th>Course fee</th><th>Linked</th><th>Skills</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{filtered.map((course) => <tr key={course.id}>
          <td><span className="code-badge">{course.code}</span></td>
          <td><b>{course.name}</b>{course.description ? <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{course.description.slice(0, 60)}{course.description.length > 60 ? "…" : ""}</div> : null}</td>
          <td>{course.category}</td>
          <td className="tabular-nums">{course.durationMonths} mo · {course.classesPerWeek}/wk</td>
          <td className="tabular-nums">{course.feeRupees == null ? "Not set" : formatINR(course.feeRupees)}</td>
          <td className="tabular-nums">{course.counts ? `${course.counts.subjects} subj · ${course.counts.syllabus} syl · ${course.counts.students} stu` : "—"}</td>
          <td>{(course.requiredSkills || []).slice(0, 2).join(", ")}{(course.requiredSkills || []).length > 2 ? ` +${course.requiredSkills.length - 2}` : ""}</td>
          <td><span className={`status-pill ${course.active ? "ok" : "bad"}`}>{course.active ? "Active" : "Archived"}</span></td>
          <td><div className="id-row-action"><button type="button" className="table-link" onClick={() => edit(course)}>Edit</button>{course.active && <button type="button" className="table-link" onClick={() => void archive(course)}>Archive</button>}</div></td>
        </tr>)}</tbody>
      </table></div>
      {!filtered.length && <p className="empty-copy">{courses.length ? "No courses match this filter." : "No courses yet. Add one or run the academic seed."}</p>}
    </div>

    {open && <div className="id-modal-backdrop"><div className="id-modal" style={{ maxWidth: 1100, width: "min(96vw, 1100px)" }}>
      <div className="erp-card-head"><div><h3>{editing ? "Edit course" : "Add course"}</h3><p>Structured fields only. No comma-separated inputs. Existing student fee/payment data is never overwritten by course edits.</p></div><button type="button" className="id-modal-close" onClick={() => setOpen(false)}>×</button></div>
      <div className="student-form-grid">
        <label>Code<input value={form.code} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g. DCA" /></label>
        <label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Course name" /></label>
        <label>Category<input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Diploma / Certificate / School" /></label>
        <label>Duration (months)<input type="number" min={1} value={form.durationMonths} onChange={(e) => setForm({ ...form, durationMonths: Number(e.target.value) })} /></label>
        <label>Classes per week<input type="number" min={1} max={7} value={form.classesPerWeek} onChange={(e) => setForm({ ...form, classesPerWeek: Number(e.target.value) })} /></label>
        <label>Duration label<input value={form.durationLabel} placeholder="e.g. 6 months" onChange={(e) => setForm({ ...form, durationLabel: e.target.value })} /></label>

        <div className="form-full inline-banner"><b>Fee structure (master defaults)</b> — Changes here do not overwrite existing student ledgers, discounts, or receipts.</div>
        <label>Course fee (₹)<input type="number" min={0} value={form.feeRupees} onChange={(e) => setForm({ ...form, feeRupees: Number(e.target.value) })} /></label>
        <label>Admission fee (₹)<input type="number" min={0} value={form.admissionFeeRupees} onChange={(e) => setForm({ ...form, admissionFeeRupees: Number(e.target.value) })} /></label>
        <label>Registration fee (₹)<input type="number" min={0} value={form.registrationFeeRupees} onChange={(e) => setForm({ ...form, registrationFeeRupees: Number(e.target.value) })} /></label>
        <label>ID card fee (₹)<input type="number" min={0} value={form.idCardFeeRupees} onChange={(e) => setForm({ ...form, idCardFeeRupees: Number(e.target.value) })} /></label>
        <label>Lab charge (₹)<input type="number" min={0} value={form.labChargeRupees} onChange={(e) => setForm({ ...form, labChargeRupees: Number(e.target.value) })} /></label>
        <label>Other charge (₹)<input type="number" min={0} value={form.otherChargeRupees} onChange={(e) => setForm({ ...form, otherChargeRupees: Number(e.target.value) })} /></label>
        <label>Installment count<input type="number" min={0} value={form.installmentCount} onChange={(e) => setForm({ ...form, installmentCount: Number(e.target.value) })} /></label>
        <label>Installment amount (₹)<input type="number" min={0} value={form.installmentAmountRupees} onChange={(e) => setForm({ ...form, installmentAmountRupees: Number(e.target.value) })} /></label>

        <SkillMultiSelect value={form.requiredSkills} onChange={(requiredSkills) => setForm({ ...form, requiredSkills })} options={skillOptions} label="Required faculty skills" />
        <ChipListInput value={form.aliases} onChange={(aliases) => setForm({ ...form, aliases })} label="Course aliases" placeholder="Type alias and press Enter" uppercase />
        <label className="form-full">Description<textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Short course description" /></label>
      </div>
      {message && <p className="form-error">{message}</p>}
      <div className="form-actions"><button type="button" className="primary-action" disabled={busy} onClick={() => void save()}>Save course</button><button type="button" className="secondary-action" onClick={() => setOpen(false)}>Cancel</button></div>
    </div></div>}
  </section>;
}
