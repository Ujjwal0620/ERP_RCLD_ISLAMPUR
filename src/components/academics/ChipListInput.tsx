"use client";

import { useState } from "react";
import { X } from "lucide-react";

type Props = {
  value: string[];
  onChange: (next: string[]) => void;
  label?: string;
  placeholder?: string;
  uppercase?: boolean;
};

function clean(value: string, uppercase: boolean) {
  const v = value.trim().replace(/\s+/g, " ");
  return uppercase ? v.toUpperCase() : v;
}

export default function ChipListInput({ value, onChange, label = "Items", placeholder = "Type and press Enter...", uppercase = false }: Props) {
  const [draft, setDraft] = useState("");
  const items = (value || []).map((v) => clean(v, uppercase)).filter(Boolean);

  function add() {
    const next = clean(draft, uppercase);
    if (!next) return;
    if (items.some((item) => item.toLowerCase() === next.toLowerCase())) {
      setDraft("");
      return;
    }
    onChange([...items, next]);
    setDraft("");
  }

  function remove(item: string) {
    onChange(items.filter((v) => v.toLowerCase() !== item.toLowerCase()));
  }

  return (
    <label className="form-full">
      <span>{label}</span>
      <div className="chip-select">
        <div className="chip-list">
          {items.map((item) => (
            <span key={item} className="chip-pill">
              {item}
              <button type="button" className="chip-remove" aria-label={`Remove ${item}`} onClick={() => remove(item)}><X size={12} /></button>
            </span>
          ))}
          {items.length === 0 && <span className="muted">No items added.</span>}
        </div>
        <div className="chip-input-row">
          <input
            value={draft}
            placeholder={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          />
          <button type="button" className="secondary-action" onClick={add}>+ Add</button>
        </div>
        <small className="muted">Press Enter or click Add. No commas needed.</small>
      </div>
    </label>
  );
}
