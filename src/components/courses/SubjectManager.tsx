"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type SubjectChapter = {
  title: string;
  sequence: number;
  description: string;
  topics: string[];
  estimatedHours: number;
};

export type SubjectRow = {
  id: string;
  code: string;
  name: string;
  courseCode: string;
  description: string;
  chapters: SubjectChapter[];
  requiredSkills: string[];
  active: boolean;
};

type FormState = {
  code: string;
  name: string;
  courseCode: string;
  description: string;
  chapters: string;
  skills: string;
  active: boolean;
};

const blank: FormState = {
  code: "",
  name: "",
  courseCode: "",
  description: "",
  chapters: "",
  skills: "",
  active: true
};

function formatChapters(chapters: SubjectChapter[]): string {
  return chapters
    .map((chapter) => [chapter.title, chapter.topics.join(", "), chapter.estimatedHours || "", chapter.description].join(" | "))
    .join("\n");
}

function parseChapters(value: string): SubjectChapter[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [title = "", topics = "", hours = "", description = ""] = line.split("|").map((part) => part.trim());
      return {
        title,
        sequence: index + 1,
        description,
        topics: topics.split(",").map((topic) => topic.trim()).filter(Boolean),
        estimatedHours: Math.max(0, Number(hours) || 0)
      };
    });
}

export default function SubjectManager({ subjects }: { subjects: SubjectRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function edit(subject: SubjectRow) {
    setEditing(subject.id);
    setForm({
      code: subject.code,
      name: subject.name,
      courseCode: subject.courseCode,
      description: subject.description,
      chapters: formatChapters(subject.chapters),
      skills: subject.requiredSkills.join(", "),
      active: subject.active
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
        courseCode: form.courseCode,
        description: form.description,
        chapters: parseChapters(form.chapters),
        requiredSkills: form.skills.split(",").map((item) => item.trim()).filter(Boolean),
        active: form.active
      };
      const response = await fetch(editing ? `/api/subjects/${editing}` : "/api/subjects", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? payload : { ...payload, code: form.code })
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(data.error || "SUBJECT_SAVE_FAILED");
      setMessage("Subject saved.");
      setOpen(false);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "SUBJECT_SAVE_FAILED");
    } finally {
      setBusy(false);
    }
  }

  async function archive(subject: SubjectRow) {
    if (!window.confirm(`Archive ${subject.code}? Existing batches keep their historical data.`)) return;
    const response = await fetch(`/api/subjects/${subject.id}`, { method: "DELETE" });
    if (response.ok) router.refresh();
  }

  return <section className="page-stack">
    <div className="erp-card">
      <div className="erp-card-head">
        <div><h2>Subject register</h2><p>Chapters drive classroom planning and teaching-hour totals.</p></div>
        <button type="button" className="primary-action" onClick={create}>Add Subject</button>
      </div>
      {message && !open && <p className="toast-message">{message}</p>}
      {subjects.length === 0 ? <p className="empty-copy">No subjects yet. Add one or run the academic seed.</p> : <div className="student-table-wrap"><table className="student-table">
        <thead><tr><th>Code</th><th>Subject</th><th>Course</th><th>Chapters</th><th>Teaching hours</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{subjects.map((subject) => {
          const hours = subject.chapters.reduce((sum, chapter) => sum + Number(chapter.estimatedHours ?? 0), 0);
          return <tr key={subject.id}>
            <td><span className="code-badge">{subject.code}</span></td>
            <td><b>{subject.name}</b></td>
            <td>{subject.courseCode || "—"}</td>
            <td className="tabular-nums">{subject.chapters.length}</td>
            <td className="tabular-nums">{hours}</td>
            <td><span className={`status-pill ${subject.active ? "ok" : "bad"}`}>{subject.active ? "Active" : "Archived"}</span></td>
            <td><div className="id-row-action"><button type="button" className="table-link" onClick={() => edit(subject)}>Edit</button>{subject.active && <button type="button" className="table-link" onClick={() => void archive(subject)}>Archive</button>}</div></td>
          </tr>;
        })}</tbody>
      </table></div>}
    </div>

    {open && <div className="id-modal-backdrop"><div className="id-modal">
      <div className="erp-card-head"><h3>{editing ? "Edit subject" : "Add subject"}</h3><button type="button" className="id-modal-close" onClick={() => setOpen(false)}>×</button></div>
      <div className="student-form-grid">
        <label>Subject code<input value={form.code} disabled={Boolean(editing)} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} /></label>
        <label>Subject name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>Course code<input value={form.courseCode} onChange={(event) => setForm({ ...form, courseCode: event.target.value.toUpperCase() })} /></label>
        <label>Required skills (comma separated)<input value={form.skills} onChange={(event) => setForm({ ...form, skills: event.target.value })} /></label>
        <label className="form-full">Description<textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        <label className="form-full">Chapters — one per line: Title | topic 1, topic 2 | hours | description<textarea rows={8} value={form.chapters} onChange={(event) => setForm({ ...form, chapters: event.target.value })} /></label>
        <label className="form-full checkbox-row"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} /> Active</label>
      </div>
      {message && <p className="form-error">{message}</p>}
      <div className="form-actions"><button type="button" className="primary-action" disabled={busy} onClick={() => void save()}>Save subject</button><button type="button" className="secondary-action" onClick={() => setOpen(false)}>Cancel</button></div>
    </div></div>}
  </section>;
}
