"use client";
import { useState } from "react";

export default function ProfilePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      const res = await fetch("/api/auth/change-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword, newPassword }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to change password.");
      setMsg("Password changed successfully.");
      setCurrentPassword(""); setNewPassword("");
    } catch (err: unknown) { setMsg(err instanceof Error ? err.message : "Unable to change password."); } finally { setBusy(false); }
  }

  return <form onSubmit={submit} style={{ display: "grid", gap: 10, maxWidth: 420 }}>
    <label>Current password<input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /></label>
    <label>New password (min 8 chars)<input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} required /></label>
    <button className="primary-btn" type="submit" disabled={busy}>{busy ? "Updating..." : "Change password"}</button>
    {msg ? <p style={{ color: msg.includes("success") ? "#027a48" : "#b42318" }}>{msg}</p> : null}
  </form>;
}
