"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import BulkMultiItemModal, { type BulkItem } from "@/components/academics/BulkMultiItemModal";
import SkillMultiSelect from "@/components/academics/SkillMultiSelect";

export type SubjectChapter = {
  _id?: string;
  title: string;
  sequence: number;
  description: string;
  topics: string[];
  estimatedHours: number;
  active?: boolean;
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
  syllabusCount?: number;
};

type ChapterDraft = {
  key: string;
  _id?: string;
  title: string;
  description: string;
  topics: string[];
  estimatedHours: number;
  active: boolean;
};

type FormState = {
  code: string;
  name: string;
  courseCode: string;
  description: string;
  requiredSkills: string[];
  active: boolean;
};

const blank: FormState = { code: "", name: "", courseCode: "", description: "", requiredSkills: [], active: true };

function uid() { return `c_${Math.random().toString(36).slice(2, 10)}`; }

function toDrafts(chapters: SubjectChapter[]): ChapterDraft[] {
  return [...chapters]
    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
    .map((chapter) => ({
      key: chapter._id || uid(),
      _id: chapter._id,
      title: chapter.title || "",
      description: chapter.description || "",
      topics: Array.isArray(chapter.topics) ? chapter.topics : [],
      estimatedHours: Number(chapter.estimatedHours ?? 0),
      active: chapter.active !== false,
    }));
}

const DEFAULT_SKILLS = ["Computer Basics", "MS Office", "Tally", "DTP", "Photoshop", "CorelDraw", "Internet", "Programming", "Web Design", "Hardware", "Networking"];

export default function SubjectManager({ subjects }: { subjects: SubjectRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(blank);
  const [chapters, setChapters] = useState<ChapterDraft[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "archived">("all");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickDesc, setQuickDesc] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const courseCodes = Array.from(new Set(subjects.map((s) => s.courseCode).filter(Boolean))).sort();
  const skillOptions = useMemo(() => Array.from(new Set([...DEFAULT_SKILLS, ...subjects.flatMap((s) => s.requiredSkills || [])])).sort(), [subjects]);
  const filtered = subjects.filter((s) => {
    if (courseFilter !== "all" && s.courseCode !== courseFilter) return false;
    if (statusFilter === "active" && !s.active) return false;
    if (statusFilter === "archived" && s.active) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [s.code, s.name, s.courseCode, s.description].join(" ").toLowerCase().includes(q);
  });

  function reset() { setForm(blank); setChapters([]); setQuickName(""); setQuickDesc(""); setEditing(null); }

  function edit(subject: SubjectRow) {
    setEditing(subject.id);
    setForm({
      code: subject.code,
      name: subject.name,
      courseCode: subject.courseCode,
      description: subject.description,
      requiredSkills: subject.requiredSkills || [],
      active: subject.active,
    });
    setChapters(toDrafts(subject.chapters || []));
    setMessage("");
    setOpen(true);
  }

  function create() { reset(); setMessage(""); setOpen(true); }

  function addChapter(name = "", description = "") {
    const title = name.trim();
    if (!title && name !== "") return;
    setChapters((prev) => [...prev, { key: uid(), title, description: description.trim(), topics: [], estimatedHours: 0, active: true }]);
  }

  function addQuick() {
    if (!quickName.trim()) return;
    addChapter(quickName, quickDesc);
    setQuickName("");
    setQuickDesc("");
  }

  function updateChapter(key: string, patch: Partial<ChapterDraft>) {
    setChapters((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  function moveChapter(index: number, dir: -1 | 1) {
    setChapters((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function removeChapter(key: string) {
    setChapters((prev) => prev.filter((c) => c.key !== key));
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const payload = {
        name: form.name.trim(),
        courseCode: form.courseCode.toUpperCase().trim(),
        description: form.description,
        requiredSkills: form.requiredSkills,
        active: form.active,
        chapters: chapters
          .map((chapter, index) => ({
            ...(chapter._id ? { _id: chapter._id } : {}),
            title: chapter.title.trim(),
            sequence: index + 1,
            description: chapter.description,
            topics: chapter.topics,
            estimatedHours: chapter.estimatedHours,
            active: chapter.active,
          }))
          .filter((chapter) => chapter.title),
      };
      const response = await fetch(editing ? `/api/subjects/${editing}` : "/api/subjects", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? payload : { ...payload, code: form.code.toUpperCase().trim() }),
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
    const refNote = typeof subject.syllabusCount === "number" ? `\n\nLinked syllabus items: ${subject.syllabusCount} (kept safe).` : "";
    if (!window.confirm(`Archive ${subject.code}? This will NOT delete any data.${refNote}\n\nHistorical records remain intact.`)) return;
    const response = await fetch(`/api/subjects/${subject.id}`, { method: "DELETE" });
    const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (!response.ok || !data.ok) { setMessage(data.error || "Could not archive subject."); return; }
    setMessage(`${subject.code} archived. Historical data was preserved.`);
    router.refresh();
  }

  return <section className="page-stack">
    <div className="erp-card">
      <div className="erp-card-head">
        <div><h2>Subject register</h2><p>Course → Subject → Chapters. Structured chapter builder (no comma-separated input). Archiving is safe and non-destructive.</p></div>
        <button type="button" className="primary-action" onClick={create}>Add Subject</button>
      </div>
      <div className="filter-row">
        <input className="search-input" placeholder="Search subject code or name..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="filter-select" value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)}>
          <option value="all">All courses</option>
          {courseCodes.map((code) => <option key={code} value={code}>{code}</option>)}
        </select>
        <select className="filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "archived")}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>
      </div>
      {message && !open && <p className="toast-message">{message}</p>}
      {filtered.length === 0 ? <p className="empty-copy">{subjects.length ? "No subjects match this filter." : "No subjects yet. Add one or run the academic seed."}</p> : <div className="student-table-wrap"><table className="student-table">
        <thead><tr><th>Code</th><th>Subject</th><th>Course</th><th>Skills</th><th>Chapters</th><th>Syllabus</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{filtered.map((subject) => (
          <>
            <tr key={subject.id}>
              <td><span className="code-badge">{subject.code}</span></td>
              <td><b>{subject.name}</b></td>
              <td>{subject.courseCode || "—"}</td>
              <td>{(subject.requiredSkills || []).slice(0, 2).join(", ")}{(subject.requiredSkills || []).length > 2 ? ` +${subject.requiredSkills.length - 2}` : ""}</td>
              <td><button type="button" className="table-link" onClick={() => setExpanded((p) => ({ ...p, [subject.id]: !p[subject.id] }))}>{subject.chapters.length} chapters {expanded[subject.id] ? "▴" : "▾"}</button></td>
              <td className="tabular-nums">{subject.syllabusCount ?? 0}</td>
              <td><span className={`status-pill ${subject.active ? "ok" : "bad"}`}>{subject.active ? "Active" : "Archived"}</span></td>
              <td><div className="id-row-action"><button type="button" className="table-link" onClick={() => edit(subject)}>Edit</button>{subject.active && <button type="button" className="table-link" onClick={() => void archive(subject)}>Archive</button>}</div></td>
            </tr>
            {expanded[subject.id] && <tr key={`${subject.id}-chapters`}><td colSpan={8}><div className="inline-banner">{subject.chapters.length ? <ol style={{ margin: 0, paddingLeft: 18 }}>{subject.chapters.map((c, i) => <li key={c._id || `${subject.id}-${i}`}><b>{c.title || "Untitled"}</b>{c.description ? ` — ${c.description}` : ""}</li>)}</ol> : <span className="muted">No chapters yet.</span>}</div></td></tr>}
          </>
        ))}</tbody>
      </table></div>}
    </div>

    {open && <div className="id-modal-backdrop"><div className="id-modal" style={{ maxWidth: 1100, width: "min(96vw, 1100px)" }}>
      <div className="erp-card-head"><div><h3>{editing ? "Edit subject" : "Add subject"}</h3><p>Course → Subject → Chapters. Existing chapter IDs are preserved on save.</p></div><button type="button" className="id-modal-close" onClick={() => setOpen(false)}>×</button></div>
      <div className="student-form-grid">
        <label>Course code<input value={form.courseCode} onChange={(event) => setForm({ ...form, courseCode: event.target.value.toUpperCase() })} placeholder="e.g. DCA" /></label>
        <label>Subject code<input value={form.code} disabled={Boolean(editing)} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} placeholder="e.g. DCA-CORE" /></label>
        <label>Subject name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Subject name" /></label>
        <label className="form-full">Description<textarea rows={2} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        <SkillMultiSelect value={form.requiredSkills} onChange={(requiredSkills) => setForm({ ...form, requiredSkills })} options={skillOptions} label="Required faculty skills" />
        <label className="form-full checkbox-row"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} /> Active</label>
      </div>

      <div className="erp-card" style={{ marginTop: 14 }}>
        <div className="erp-card-head">
          <div><h4>Chapters ({chapters.length})</h4><p>Add chapters one by one or bulk-insert multiple lines. No commas needed.</p></div>
          <div className="id-row-action">
            <button type="button" className="secondary-action" onClick={() => addChapter("New chapter", "")}><Plus size={14} /> Add Chapter</button>
            <button type="button" className="secondary-action" onClick={() => setBulkOpen(true)}>+ Add Multiple Chapters</button>
          </div>
        </div>

        <div className="quick-add-row">
          <input value={quickName} placeholder="Chapter name..." onChange={(e) => setQuickName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addQuick(); } }} />
          <input value={quickDesc} placeholder="Optional description..." onChange={(e) => setQuickDesc(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addQuick(); } }} />
          <button type="button" className="primary-action" onClick={addQuick}>+ Add</button>
        </div>

        <div className="chapter-rows">
          {chapters.map((chapter, index) => (
            <div className="chapter-row" key={chapter.key}>
              <div className="row-index">#{index + 1}</div>
              <input value={chapter.title} placeholder="Chapter name" onChange={(e) => updateChapter(chapter.key, { title: e.target.value })} />
              <input value={chapter.description} placeholder="Description (optional)" onChange={(e) => updateChapter(chapter.key, { description: e.target.value })} />
              <div className="row-actions">
                <button type="button" className="table-link" disabled={index === 0} onClick={() => moveChapter(index, -1)} aria-label="Move up"><ArrowUp size={14} /></button>
                <button type="button" className="table-link" disabled={index === chapters.length - 1} onClick={() => moveChapter(index, 1)} aria-label="Move down"><ArrowDown size={14} /></button>
                <button type="button" className="table-link" onClick={() => removeChapter(chapter.key)} aria-label="Remove"><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
          {!chapters.length && <p className="empty-copy">No chapters yet. Add one or use bulk insert.</p>}
        </div>
      </div>

      {message && <p className="form-error">{message}</p>}
      <div className="form-actions"><button type="button" className="primary-action" disabled={busy} onClick={() => void save()}>Save subject</button><button type="button" className="secondary-action" onClick={() => setOpen(false)}>Cancel</button></div>
    </div></div>}

    <BulkMultiItemModal
      open={bulkOpen}
      onClose={() => setBulkOpen(false)}
      title="Add Multiple Chapters"
      itemLabel="Chapter"
      supportsDescription
      onConfirm={(items: BulkItem[]) => {
        setChapters((prev) => [...prev, ...items.map((item) => ({ key: uid(), title: item.title, description: item.description, topics: [], estimatedHours: 0, active: true }))]);
      }}
    />
  </section>;
}
