"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";

type Props = {
  value: string[];
  onChange: (next: string[]) => void;
  options: string[];
  label?: string;
  placeholder?: string;
};

function clean(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export default function SkillMultiSelect({ value, onChange, options, label = "Required skills", placeholder = "Search or add a skill..." }: Props) {
  const [query, setQuery] = useState("");
  const selected = useMemo(() => Array.from(new Set((value || []).map(clean).filter(Boolean))), [value]);
  const normalized = new Set(selected.map((v) => v.toLowerCase()));
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options
      .filter((option) => !normalized.has(option.toLowerCase()))
      .filter((option) => !q || option.toLowerCase().includes(q))
      .slice(0, 24);
  }, [options, query, normalized]);

  function addSkill(raw: string) {
    const next = clean(raw);
    if (!next) return;
    if (normalized.has(next.toLowerCase())) {
      setQuery("");
      return;
    }
    onChange([...selected, next]);
    setQuery("");
  }

  function removeSkill(skill: string) {
    onChange(selected.filter((item) => item.toLowerCase() !== skill.toLowerCase()));
  }

  const canAddCustom = clean(query).length > 0 && !options.some((o) => o.toLowerCase() === clean(query).toLowerCase()) && !normalized.has(clean(query).toLowerCase());

  return (
    <label className="form-full">
      <span>{label} <small className="muted">({selected.length} selected)</small></span>
      <div className="chip-select">
        <div className="chip-list">
          {selected.map((skill) => (
            <span key={skill} className="chip-pill">
              {skill}
              <button type="button" className="chip-remove" aria-label={`Remove ${skill}`} onClick={() => removeSkill(skill)}><X size={12} /></button>
            </span>
          ))}
          {selected.length === 0 && <span className="muted">No skills selected yet.</span>}
        </div>
        <div className="chip-input-row">
          <input value={query} placeholder={placeholder} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSkill(query); } }} />
          {canAddCustom && <button type="button" className="secondary-action" onClick={() => addSkill(query)}>+ Add custom</button>}
        </div>
        <div className="chip-options">
          {filtered.map((option) => (
            <button type="button" key={option} className="chip-option" onClick={() => addSkill(option)}>{option}</button>
          ))}
          {!filtered.length && <span className="muted">No matching skills.</span>}
        </div>
      </div>
    </label>
  );
}
