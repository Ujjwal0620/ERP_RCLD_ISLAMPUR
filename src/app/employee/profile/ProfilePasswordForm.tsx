"use client";
import { useState } from "react";
import { LockKeyhole, CheckCircle2, AlertCircle } from "lucide-react";

export default function ProfilePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/auth/change-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword, newPassword }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to change password.");
      setMsg({ text: "Password changed successfully.", ok: true });
      setCurrentPassword(""); setNewPassword("");
    } catch (err: unknown) { setMsg({ text: err instanceof Error ? err.message : "Unable to change password.", ok: false }); } finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="grid max-w-md gap-4">
    <label className="flex flex-col gap-1.5 text-xs font-bold text-slate-600">
      Current password
      <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-[#102a43] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
    </label>
    <label className="flex flex-col gap-1.5 text-xs font-bold text-slate-600">
      New password (minimum 8 characters)
      <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} required className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-[#102a43] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
    </label>
    <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#102a43] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#1e4976] disabled:opacity-50">
      <LockKeyhole size={15} /> {busy ? "Updating…" : "Change Password"}
    </button>
    {msg ? <div role="status" className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold ${msg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700"}`}>
      {msg.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />} {msg.text}
    </div> : null}
  </form>;
}
