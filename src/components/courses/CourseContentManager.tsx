"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type ContentTopic = {
  title: string;
  type: "THEORY" | "PRACTICAL" | "PROJECT";
  hours: number;
  resources: string[];
};

export type ContentModule = {
  title: string;
  sequence: number;
  description: string;
  topics: ContentTopic[];
};

export type ContentRow = {
  id: string;
  courseCode: string;
  subjectCode: string;
  title: string;
  term: string;
  description: string;
  modules: ContentModule[];
  active: boolean;
};

type FormState = {
  courseCode: string;
  subjectCode: string;
  title: string;
  term: string;
  description: string;
  modules: string;
  active: boolean;
};

const blank: FormState = {
  courseCode: "",
  subjectCode: "",
  title: "",
  term: "",
  description: "",
  modules: "",
  active: true
};

function formatModules(modules: ContentModule[]): string {
  return modules
    .map((moduleRow) => [moduleRow.title, moduleRow.topics.map((topic) => topic.title).join(", "), moduleRow.description].join(" | "))
    .join("\n");
}

function topicSpecKey(moduleTitle: string, topicTitle: string): string {
  return `${moduleTitle.trim().toLowerCase()}::${topicTitle.trim().toLowerCase()}`;
}

function parseModules(value: string, specs: Map<string, ContentTopic>): ContentModule[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [title = "", topics = "", description = ""] = line.split("|").map((part) => part.trim());
      return {
        title,
        sequence: index + 1,
        description,
        topics: topics
          .split(",")
          .map((topic) => topic.trim())
          .filter(Boolean)
          .map((topicTitle) => specs.get(topicSpecKey(title, topicTitle)) ?? {
            title: topicTitle,
            type: "THEORY",
            hours: 0,
            resources: []
          })
      };
    });
}

export default function CourseContentManager({ contents }: { contents: ContentRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(blank);
  const [specs, setSpecs] = useState<Map<string, ContentTopic>>(new Map());
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function edit(content: ContentRow) {
    const nextSpecs = new Map<string, ContentTopic>();
    for (const moduleRow of content.modules) {
      for (const topic of moduleRow.topics) nextSpecs.set(topicSpecKey(moduleRow.title, topic.title), topic);
    }
    setSpecs(nextSpecs);
    setEditing(content.id);
    setForm({
      courseCode: content.courseCode,
      subjectCode: content.subjectCode,
      title: content.title,
      term: content.term,
      description: content.description,
      modules: formatModules(content.modules),
      active: content.active
    });
    setMessage("");
    setOpen(true);
  }

  function create() {
    setSpecs(new Map());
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
        courseCode: form.courseCode,
        subjectCode: form.subjectCode,
        title: form.title,
        term: form.term,
        description: form.description,
        modules: parseModules(form.modules, specs),
        active: form.active
      };
      const response = await fetch(editing ? `/api/course-content/${editing}` : "/api/course-content", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(data.error || "CONTENT_SAVE_FAILED");
      setMessage("Syllabus saved.");
      setOpen(false);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "CONTENT_SAVE_FAILED");
    } finally {
      setBusy(false);
    }
  }

  async function archive(content: ContentRow) {
    if (!window.confirm(`Archive ${content.title}? Existing batches keep their historical data.`)) return;
    const response = await fetch(`/api/course-content/${content.id}`, { method: "DELETE" });
    if (response.ok) router.refresh();
  }

  return <section className="page-stack">
    <div className="erp-card">
      <div className="erp-card-head">
        <div><h2>Syllabus builder</h2><p>Modules and topics are stored per course and drive classroom delivery.</p></div>
        <button type="button" className="primary-action" onClick={create}>Add Syllabus</button>
      </div>
      {message && !open && <p className="toast-message">{message}</p>}
      {contents.length === 0 ? <p className="empty-copy">No course content yet. Add one or run the academic seed.</p> : <div className="course-content-grid">
        {contents.map((content) => {
          const topics = content.modules.reduce((sum, moduleRow) => sum + moduleRow.topics.length, 0);
          return <article className="erp-card" key={content.id}>
            <div className="erp-card-head"><div><h3>{content.title}</h3><p>{content.courseCode} · {content.term || "—"}</p></div><span className={`status-pill ${content.active ? "ok" : "bad"}`}>{content.active ? `${content.modules.length} modules` : "Archived"}</span></div>
            <p>{content.description}</p>
            <div className="course-content-meta"><span className="status-pill">{topics} topics</span><span className="status-pill">{content.subjectCode || "No subject code"}</span></div>
            <ul className="profile-list">{content.modules.slice(0, 5).map((moduleRow) => <li key={moduleRow.sequence}><b>{moduleRow.title}</b><span>{moduleRow.topics.length} topics</span></li>)}</ul>
            <div className="id-row-action"><button type="button" className="table-link" onClick={() => edit(content)}>Edit</button>{content.active && <button type="button" className="table-link" onClick={() => void archive(content)}>Archive</button>}</div>
          </article>;
        })}
      </div>}
    </div>

    {open && <div className="id-modal-backdrop"><div className="id-modal">
      <div className="erp-card-head"><h3>{editing ? "Edit syllabus" : "Add syllabus"}</h3><button type="button" className="id-modal-close" onClick={() => setOpen(false)}>×</button></div>
      <div className="student-form-grid">
        <label>Course code<input value={form.courseCode} onChange={(event) => setForm({ ...form, courseCode: event.target.value.toUpperCase() })} /></label>
        <label>Subject code<input value={form.subjectCode} onChange={(event) => setForm({ ...form, subjectCode: event.target.value.toUpperCase() })} /></label>
        <label>Title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
        <label>Term / level<input value={form.term} onChange={(event) => setForm({ ...form, term: event.target.value })} /></label>
        <label className="form-full">Description<textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        <label className="form-full">Modules — one per line: Module title | topic 1, topic 2 | description<textarea rows={9} value={form.modules} onChange={(event) => setForm({ ...form, modules: event.target.value })} /></label>
        <label className="form-full"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} /> Active</label>
      </div>
      {message && <p className="form-error">{message}</p>}
      <div className="form-actions"><button type="button" className="primary-action" disabled={busy} onClick={() => void save()}>Save syllabus</button><button type="button" className="secondary-action" onClick={() => setOpen(false)}>Cancel</button></div>
    </div></div>}
  </section>;
}

