"use client";

import { useState } from "react";

type SetupResult = {
  ok?: boolean;
  action?: string;
  email?: string;
  message?: string;
  error?: string;
  code?: string;
  database?: string;
  accountFound?: boolean;
  accountRole?: string | null;
  accountStatus?: string | null;
  superAdminCount?: number;
  setupAllowed?: boolean;
};

export default function SetupAdminPage() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SetupResult | null>(null);
  const [error, setError] = useState("");

  async function runSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/auth/bootstrap", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      const data = (await response.json()) as SetupResult;
      if (!response.ok) {
        setResult(data);
        setError(data.error || data.code || "Administrator setup failed.");
        return;
      }
      setResult(data);
    } catch {
      setError("Could not reach the setup API. Check that this deployment is Ready and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#f3f6fb", color: "#10233f", fontFamily: "Arial, sans-serif" }}>
      <section style={{ width: "100%", maxWidth: 480, background: "#fff", border: "1px solid #dce4ef", borderRadius: 16, padding: 28, boxShadow: "0 12px 36px rgba(16,35,63,.08)" }}>
        <p style={{ margin: 0, color: "#1764ad", fontSize: 12, fontWeight: 700, letterSpacing: 1.2 }}>RCLD ISLAMPUR ERP</p>
        <h1 style={{ margin: "10px 0 8px", fontSize: 25 }}>Administrator setup</h1>
        <p style={{ margin: "0 0 22px", color: "#52627a", lineHeight: 1.55, fontSize: 14 }}>
          This one-time page creates or repairs the Super Admin account using the credentials configured in your Vercel Production environment.
        </p>
        <form onSubmit={runSetup}>
          <label htmlFor="bootstrap-token" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 8 }}>Temporary setup token</label>
          <input
            id="bootstrap-token"
            type="password"
            autoComplete="off"
            required
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="Enter SUPER_ADMIN_BOOTSTRAP_TOKEN"
            style={{ boxSizing: "border-box", width: "100%", padding: "13px 14px", border: "1px solid #cbd5e1", borderRadius: 9, fontSize: 15, marginBottom: 14 }}
          />
          <button type="submit" disabled={busy || !token.trim()} style={{ width: "100%", border: 0, borderRadius: 9, padding: 14, color: "#fff", background: busy ? "#7894b5" : "#145da0", fontSize: 15, fontWeight: 700, cursor: busy ? "wait" : "pointer" }}>
            {busy ? "Connecting to MongoDB…" : "Create / repair Super Admin"}
          </button>
        </form>
        {error && <div role="alert" style={{ marginTop: 18, padding: 13, borderRadius: 9, background: "#fff1f0", color: "#a12820", fontSize: 14 }}>{error}</div>}
        {result?.ok && <div role="status" style={{ marginTop: 18, padding: 14, borderRadius: 9, background: "#ecfdf3", color: "#17633a", fontSize: 14 }}>
          <strong>Administrator setup successful</strong>
          <p style={{ margin: "8px 0 0" }}>Email: {result.email}</p>
          <p style={{ margin: "6px 0 0" }}>{result.message}</p>
          <a href="/login" style={{ display: "inline-block", marginTop: 12, color: "#145da0", fontWeight: 700 }}>Go to login</a>
        </div>}
        <p style={{ margin: "20px 0 0", color: "#66758b", fontSize: 12, lineHeight: 1.5 }}>
          Security: this page requires your private setup token. After successful setup, remove all temporary SUPER_ADMIN_* variables from Vercel and redeploy. Do not share the token or administrator password.
        </p>
      </section>
    </main>
  );
}
