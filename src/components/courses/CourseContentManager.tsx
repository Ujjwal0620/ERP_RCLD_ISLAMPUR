"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import BulkMultiItemModal, { type BulkItem } from "@/components/academics/BulkMultiItemModal";

export type ContentTopic = {
  title: string;
  type: "THEORY" | "PRACTICAL" | "PROJECT";
  hours: number;
  resources: string[];
  description?: string;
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

type TopicDraft = { key: string; title: string; description: string; type: "THEORY" | "PRACTICAL" | "PROJECT"; hours: number; resources: string[] };
type ModuleDraft = { key: string; title: string; description: string; topics: TopicDraft[]; collapsed: boolean };

type FormState = { courseCode: string; subjectCode: string; title: string; term: string; description: string; active: boolean };

const blank: FormState = { courseCode: "", subjectCode: "", title: "", term: "", description: "", active: true };
function uid() { return `m_${Math.random().toString(36).slice(2, 10)}`; }

function toDrafts(modules: ContentModule[]): ModuleDraft[] {
  return [...modules].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0)).map((m) => ({
    key: uid(),
    title: m.title || "",
    description: m.description || "",
    collapsed: false,
    topics: (m.topics || []).map((t) => ({ key: uid(), title: t.title || "", description: "", type: t.type || "THEORY", hours: Number(t.hours ?? 0), resources: Array.isArray(t.resources) ? t.resources : [] })),
  }));
}

export default function CourseContentManager({ contents }: { contents: ContentRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(blank);
  const [modules, setModules] = useState<ModuleDraft[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "archived">("all");
  const [bulkModuleOpen, setBulkModuleOpen] = useState(false);
  const [bulkTopicModuleKey, setBulkTopicModuleKey] = useState<string | null>(null);
  const [quickTopic, setQuickTopic] = useState<Record<string, string>>({});

  const courseCodes = Array.from(new Set(contents.map((c) => c.courseCode).filter(Boolean))).sort();
  const filtered = contents.filter((content) => {
    if (courseFilter !== "all" && content.courseCode !== courseFilter) return false;
    if (statusFilter === "active" && !content.active) return false;
    if (statusFilter === "archived" && content.active) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [content.courseCode, content.subjectCode, content.title, content.term, content.description].join(" ").toLowerCase().includes(q);
  });

  function create() { setEditing(null); setForm(blank); setModules([]); setMessage(""); setOpen(true); }
  function edit(content: ContentRow) {
    setEditing(content.id);
    setForm({ courseCode: content.courseCode, subjectCode: content.subjectCode, title: content.title, term: content.term, description: content.description, active: content.active });
    setModules(toDrafts(content.modules || []));
    setMessage("");
    setOpen(true);
  }

  function addModule(title = "New module", description = "") {
    setModules((prev) => [...prev, { key: uid(), title, description, collapsed: false, topics: [] }]);
  }
  function updateModule(key: string, patch: Partial<ModuleDraft>) { setModules((prev) => prev.map((m) => m.key === key ? { ...m, ...patch } : m)); }
  function moveModule(index: number, dir: -1 | 1) { setModules((prev) => { const next=[...prev]; const t=index+dir; if(t<0||t>=next.length) return prev; const [it]=next.splice(index,1); next.splice(t,0,it); return next; }); }
  function removeModule(key: string) { if (!window.confirm("Remove this module from the editor? Save to apply.")) return; setModules((prev) => prev.filter((m) => m.key !== key)); }
  function addTopic(moduleKey: string, title: string) { const t=title.trim(); if(!t) return; setModules((prev)=>prev.map((m)=>m.key===moduleKey?{...m,topics:[...m.topics,{key:uid(),title:t,description:"",type:"THEORY",hours:0,resources:[]}]}:m)); }
  function updateTopic(moduleKey: string, topicKey: string, patch: Partial<TopicDraft>) { setModules((prev)=>prev.map((m)=>m.key===moduleKey?{...m,topics:m.topics.map((t)=>t.key===topicKey?{...t,...patch}:t)}:m)); }
  function moveTopic(moduleKey: string, index: number, dir: -1 | 1) { setModules((prev)=>prev.map((m)=>{ if(m.key!==moduleKey) return m; const next=[...m.topics]; const t=index+dir; if(t<0||t>=next.length) return m; const [it]=next.splice(index,1); next.splice(t,0,it); return {...m,topics:next}; })); }
  function removeTopic(moduleKey: string, topicKey: string) { setModules((prev)=>prev.map((m)=>m.key===moduleKey?{...m,topics:m.topics.filter((t)=>t.key!==topicKey)}:m)); }

  async function save() {
    setBusy(true); setMessage("");
    try {
      const payload = {
        courseCode: form.courseCode.toUpperCase().trim(),
        subjectCode: form.subjectCode.toUpperCase().trim(),
        title: form.title.trim(),
        term: form.term,
        description: form.description,
        active: form.active,
        modules: modules.map((m, index) => ({
          title: m.title.trim(),
          sequence: index + 1,
          description: m.description,
          topics: m.topics.filter((t) => t.title.trim()).map((t) => ({ title: t.title.trim(), type: t.type, hours: Number(t.hours) || 0, resources: t.resources || [] })),
        })).filter((m) => m.title),
      };
      const response = await fetch(editing ? `/api/course-content/${editing}` : "/api/course-content", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(data.error || "CONTENT_SAVE_FAILED");
      setMessage("Syllabus saved. Existing records were preserved safely.");
      setOpen(false);
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "CONTENT_SAVE_FAILED"); }
    finally { setBusy(false); }
  }

  async function archive(content: ContentRow) {
    if (!window.confirm(`Archive ${content.title}? This will NOT delete any data. Existing batches and history remain intact.`)) return;
    const response = await fetch(`/api/course-content/${content.id}`, { method: "DELETE" });
    const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (!response.ok || !data.ok) { setMessage(data.error || "Could not archive syllabus."); return; }
    setMessage(`"${content.title}" archived. Historical data was preserved.`);
    router.refresh();
  }

  const totalTopics = modules.reduce((sum, m) => sum + m.topics.length, 0);

  return <section className="page-stack">
    <div className="erp-card">
      <div className="erp-card-head">
        <div><h2>Course syllabus & practical content</h2><p>Course → Module → Topic. Structured builder (no comma-separated topic input). Archiving is safe and non-destructive.</p></div>
        <button type="button" className="primary-action" onClick={create}>Add Syllabus</button>
      </div>
      <div className="filter-row">
        <input className="search-input" placeholder="Search title, course, term..." value={query} onChange={(e) => setQuery(e.target.value)} />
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
      {filtered.length === 0 ? <p className="empty-copy">{contents.length ? "No syllabus items match this filter." : "No course content yet. Add one or run the academic seed."}</p> : <div className="course-content-grid">
        {filtered.map((content) => {
          const topics = content.modules.reduce((sum, moduleRow) => sum + moduleRow.topics.length, 0);
          return <article className="erp-card" key={content.id}>
            <div className="erp-card-head"><div><h3>{content.title}</h3><p>{content.courseCode} · {content.term || "—"}</p></div><span className={`status-pill ${content.active ? "ok" : "bad"}`}>{content.active ? `${content.modules.length} modules` : "Archived"}</span></div>
            <p>{content.description || "No description."}</p>
            <div className="course-content-meta"><span className="status-pill">{topics} topics</span><span className="status-pill">{content.subjectCode || "No subject code"}</span></div>
            <ul className="profile-list">{content.modules.slice(0, 5).map((moduleRow, i) => <li key={`${content.id}-${i}`}><b>{moduleRow.title}</b><span>{moduleRow.topics.length} topics</span></li>)}</ul>
            <div className="id-row-action"><button type="button" className="table-link" onClick={() => edit(content)}>Edit</button>{content.active && <button type="button" className="table-link" onClick={() => void archive(content)}>Archive</button>}</div>
          </article>;
        })}
      </div>}
    </div>

    {open && <div className="id-modal-backdrop"><div className="id-modal" style={{ maxWidth: 1200, width: "min(96vw, 1200px)" }}>
      <div className="erp-card-head"><div><h3>{editing ? "Edit syllabus" : "Add syllabus"}</h3><p>Course → Module → Topic. No comma-separated topic input. Existing data is preserved by safe save.</p></div><button type="button" className="id-modal-close" onClick={() => setOpen(false)}>×</button></div>
      <div className="student-form-grid">
        <label>Course code<input value={form.courseCode} onChange={(e) => setForm({ ...form, courseCode: e.target.value.toUpperCase() })} /></label>
        <label>Subject code<input value={form.subjectCode} onChange={(e) => setForm({ ...form, subjectCode: e.target.value.toUpperCase() })} /></label>
        <label>Title<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
        <label>Term / level<input value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} /></label>
        <label className="form-full">Description<textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <label className="form-full checkbox-row"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active</label>
      </div>

      <div className="erp-card" style={{ marginTop: 14 }}>
        <div className="erp-card-head">
          <div><h4>Modules ({modules.length}) · Topics ({totalTopics})</h4><p>Add modules, then add topics inside each module. Use bulk insert for many items at once.</p></div>
          <div className="id-row-action">
            <button type="button" className="secondary-action" onClick={() => addModule()}><Plus size={14} /> Add Module</button>
            <button type="button" className="secondary-action" onClick={() => setBulkModuleOpen(true)}>+ Add Multiple Modules</button>
            <button type="button" className="secondary-action" onClick={() => setModules((prev) => prev.map((m) => ({ ...m, collapsed: !prev.every((x) => x.collapsed) })))}>{modules.every((m) => m.collapsed) ? "Expand all" : "Collapse all"}</button>
          </div>
        </div>

        {modules.map((moduleRow, index) => (
          <div className="module-card" key={moduleRow.key}>
            <div className="module-card-head">
              <button type="button" className="table-link" onClick={() => updateModule(moduleRow.key, { collapsed: !moduleRow.collapsed })} aria-label="Toggle module">{moduleRow.collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}</button>
              <span className="status-pill">Module {index + 1}</span>
              <input style={{ flex: 1, minWidth: 180 }} value={moduleRow.title} placeholder="Module name" onChange={(e) => updateModule(moduleRow.key, { title: e.target.value })} />
              <span className="status-pill">{moduleRow.topics.length} topics</span>
              <div className="row-actions">
                <button type="button" className="table-link" disabled={index === 0} onClick={() => moveModule(index, -1)}><ArrowUp size={14} /></button>
                <button type="button" className="table-link" disabled={index === modules.length - 1} onClick={() => moveModule(index, 1)}><ArrowDown size={14} /></button>
                <button type="button" className="secondary-action" onClick={() => setBulkTopicModuleKey(moduleRow.key)}>+ Add Multiple Topics</button>
                <button type="button" className="table-link" onClick={() => removeModule(moduleRow.key)}><Trash2 size={14} /></button>
              </div>
            </div>
            {!moduleRow.collapsed && <div className="module-card-body">
              <label className="form-full">Module description<input value={moduleRow.description} placeholder="Optional module description" onChange={(e) => updateModule(moduleRow.key, { description: e.target.value })} /></label>
              <div className="quick-add-row" style={{ marginTop: 10 }}>
                <input value={quickTopic[moduleRow.key] || ""} placeholder="Enter topic name..." onChange={(e) => setQuickTopic((p) => ({ ...p, [moduleRow.key]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTopic(moduleRow.key, quickTopic[moduleRow.key] || ""); setQuickTopic((p) => ({ ...p, [moduleRow.key]: "" })); } }} />
                <div className="muted" style={{ alignSelf: "center" }}>Press Enter to add topic quickly</div>
                <button type="button" className="primary-action" onClick={() => { addTopic(moduleRow.key, quickTopic[moduleRow.key] || ""); setQuickTopic((p) => ({ ...p, [moduleRow.key]: "" })); }}>+ Add Topic</button>
              </div>
              <div className="topic-rows">
                {moduleRow.topics.map((topic, tIndex) => (
                  <div className="topic-row" key={topic.key}>
                    <div className="row-index">{tIndex + 1}</div>
                    <input value={topic.title} placeholder="Topic name" onChange={(e) => updateTopic(moduleRow.key, topic.key, { title: e.target.value })} />
                    <div style={{ display: "flex", gap: 8 }}>
                      <select value={topic.type} onChange={(e) => updateTopic(moduleRow.key, topic.key, { type: e.target.value as TopicDraft["type"] })}>
                        <option value="THEORY">Theory</option>
                        <option value="PRACTICAL">Practical</option>
                        <option value="PROJECT">Project</option>
                      </select>
                      <input type="number" min={0} value={topic.hours} onChange={(e) => updateTopic(moduleRow.key, topic.key, { hours: Number(e.target.value) })} style={{ width: 90 }} />
                    </div>
                    <div className="row-actions">
                      <button type="button" className="table-link" disabled={tIndex === 0} onClick={() => moveTopic(moduleRow.key, tIndex, -1)}><ArrowUp size={14} /></button>
                      <button type="button" className="table-link" disabled={tIndex === moduleRow.topics.length - 1} onClick={() => moveTopic(moduleRow.key, tIndex, 1)}><ArrowDown size={14} /></button>
                      <button type="button" className="table-link" onClick={() => removeTopic(moduleRow.key, topic.key)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
                {!moduleRow.topics.length && <p className="empty-copy">No topics yet. Add one or use bulk insert.</p>}
              </div>
            </div>}
          </div>
        ))}
        {!modules.length && <p className="empty-copy">No modules yet. Add one module or use bulk insert.</p>}
      </div>

      {message && <p className="form-error">{message}</p>}
      <div className="form-actions">
        <button type="button" className="primary-action" disabled={busy} onClick={() => void save()}>Save syllabus</button>
        <button type="button" className="secondary-action" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div></div>}

    <BulkMultiItemModal open={bulkModuleOpen} onClose={() => setBulkModuleOpen(false)} title="Add Multiple Modules" itemLabel="Module" supportsDescription onConfirm={(items: BulkItem[]) => { setModules((prev) => [...prev, ...items.map((item) => ({ key: uid(), title: item.title, description: item.description, collapsed: false, topics: [] }))]); }} />
    <BulkMultiItemModal open={Boolean(bulkTopicModuleKey)} onClose={() => setBulkTopicModuleKey(null)} title="Add Multiple Topics" itemLabel="Topic" supportsDescription={false} onConfirm={(items: BulkItem[]) => { if (!bulkTopicModuleKey) return; setModules((prev) => prev.map((m) => m.key === bulkTopicModuleKey ? { ...m, topics: [...m.topics, ...items.map((item) => ({ key: uid(), title: item.title, description: "", type: "THEORY" as const, hours: 0, resources: [] }))] } : m)); }} />
  </section>;
}
