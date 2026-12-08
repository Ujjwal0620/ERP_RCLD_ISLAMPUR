"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";

export type BulkItem = { title: string; description: string };

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  itemLabel: string;
  supportsDescription?: boolean;
  onConfirm: (items: BulkItem[]) => void;
};

function parseLines(text: string, stripNumbering: boolean, skipDuplicates: boolean): BulkItem[] {
  const lines = text.split(/\r?\n/);
  const seen = new Set<string>();
  const items: BulkItem[] = [];
  for (const raw of lines) {
    let line = raw.trim();
    if (!line) continue;
    if (stripNumbering) line = line.replace(/^(?:\(?\d+[\).:-]?|[-*•]+)\s+/, "").trim();
    if (!line) continue;
    const parts = line.split("|");
    const title = (parts[0] || "").trim();
    const description = parts.slice(1).join("|").trim();
    if (!title) continue;
    const key = `${title.toLowerCase()}::${description.toLowerCase()}`;
    if (skipDuplicates && seen.has(key)) continue;
    seen.add(key);
    items.push({ title, description });
  }
  return items;
}

export default function BulkMultiItemModal({ open, onClose, title, itemLabel, supportsDescription = true, onConfirm }: Props) {
  const [text, setText] = useState("");
  const [stripNumbering, setStripNumbering] = useState(true);
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const items = useMemo(() => parseLines(text, stripNumbering, skipDuplicates), [text, stripNumbering, skipDuplicates]);

  function removeAt(index: number) {
    const next = items.filter((_, i) => i !== index);
    setText(next.map((item) => supportsDescription && item.description ? `${item.title} | ${item.description}` : item.title).join("\n"));
  }

  function confirm() {
    if (!items.length) return;
    onConfirm(items);
    setText("");
    onClose();
  }

  if (!open) return null;
  return (
    <div className="id-modal-backdrop">
      <div className="id-modal bulk-modal">
        <div className="erp-card-head">
          <div>
            <h3>{title}</h3>
            <p>One {itemLabel.toLowerCase()} per line. {supportsDescription ? "Optional: `Title | Description`." : ""} Commas inside names are kept intact.</p>
          </div>
          <button type="button" className="id-modal-close" onClick={onClose}><X size={18} /></button>
        </div>

        <textarea
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={supportsDescription ? `${itemLabel} name 1 | Optional description\n${itemLabel} name 2\n${itemLabel} name 3 | Optional description` : `${itemLabel} name 1\n${itemLabel} name 2\n${itemLabel} name 3`}
        />

        <div className="bulk-options">
          <label className="checkbox-row"><input type="checkbox" checked={stripNumbering} onChange={(e) => setStripNumbering(e.target.checked)} /> Auto-strip leading numbering/bullets</label>
          <label className="checkbox-row"><input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} /> Skip blank lines & duplicate titles</label>
        </div>

        <div className="bulk-preview">
          <div className="bulk-preview-head"><b>Live preview</b><span className="status-pill">{items.length} ready</span></div>
          {items.length === 0 ? <p className="empty-copy">Paste or type items to preview them here.</p> : (
            <div className="student-table-wrap">
              <table className="student-table">
                <thead><tr><th>#</th><th>Title</th>{supportsDescription && <th>Description</th>}<th></th></tr></thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={`${item.title}-${index}`}>
                      <td className="tabular-nums">{index + 1}</td>
                      <td>{item.title}</td>
                      {supportsDescription && <td>{item.description || "—"}</td>}
                      <td><button type="button" className="table-link" onClick={() => removeAt(index)}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="form-actions">
          <button type="button" className="secondary-action" onClick={onClose}>Cancel</button>
          <button type="button" className="primary-action" disabled={!items.length} onClick={confirm}>Insert {items.length} {itemLabel.toLowerCase()}{items.length === 1 ? "" : "s"}</button>
        </div>
      </div>
    </div>
  );
}
