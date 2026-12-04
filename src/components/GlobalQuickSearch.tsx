"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

type Result = { stCode: string; name: string; course: string; phone: string };

export default function GlobalQuickSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 0);
      }
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!query.trim()) { setResults([]); return; }
    const timer = setTimeout(async () => {
      const response = await fetch(`/api/search/students?q=${encodeURIComponent(query)}`);
      const data = await response.json().catch(() => ({})) as { results?: Result[] };
      setResults(data.results ?? []);
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  return <>
    <button type="button" className="quick-search-trigger" onClick={() => { setOpen(true); setTimeout(() => inputRef.current?.focus(), 0); }}><Search size={16} /><span>Quick search</span><kbd>Ctrl+K</kbd></button>
    {open && <div className="id-modal-backdrop" onMouseDown={() => setOpen(false)}><div className="quick-search-modal" onMouseDown={(event) => event.stopPropagation()}>
      <div className="quick-search-input"><Search size={18} /><input ref={inputRef} value={query} placeholder="Jump to any student by registration number, name, father or phone" onChange={(event) => setQuery(event.target.value)} /><button type="button" onClick={() => setOpen(false)}>Esc</button></div>
      <div className="quick-search-results">{results.length ? results.map((result) => <Link key={result.stCode} href={`/dashboard/students/${encodeURIComponent(result.stCode)}`} onClick={() => setOpen(false)}><b>{result.name}</b><span className="code-badge">{result.stCode}</span><small>{result.course || result.phone}</small></Link>) : <p className="empty-copy">{query ? "No matching student found." : "Type a registration number, name or phone number."}</p>}</div>
    </div></div>}
  </>;
}
