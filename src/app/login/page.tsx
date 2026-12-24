"use client";
import { Suspense, useState, type FormEvent } from "react";
import { ShieldCheck, LockKeyhole, LoaderCircle, UserRound } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import BrandLogo from "@/components/BrandLogo";

type Portal = "admin" | "employee";

function LoginPageContent() {
  const search = useSearchParams();
  const initial = search.get("portal") === "employee" ? "employee" : "admin";
  const [portal, setPortal] = useState<Portal>(initial);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password, portal }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to sign in.");
      router.replace(data.redirectTo || (data.role === "EMPLOYEE" ? "/employee" : "/dashboard"));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-aside">
        <div className="brand-lockup">
          <BrandLogo />
          <div>
            <strong>RCLD ISLAMPUR</strong>
            <span>INSTITUTE ERP</span>
          </div>
        </div>
        <div className="aside-copy">
          <span className="eyebrow">INSTITUTE OPERATIONS</span>
          <h1>
            Everything connected.
            <br />
            <em>One institute.</em>
          </h1>
          <p>
            A unified workspace for admissions, students, batches, fees, attendance, tasks and daily institute operations.
          </p>
        </div>
        <div className="aside-foot">
          <ShieldCheck size={16} /> Secure role-based access · Super Admin controlled
        </div>
      </section>
      <section className="login-main">
        <form className="login-card" onSubmit={submit}>
          <div className="mobile-brand">
            <BrandLogo />
            <strong>RCLD ISLAMPUR</strong>
          </div>
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Sign in to your workspace</h2>
          <p className="muted">Use the correct portal for your account type.</p>

          <div className="role-options" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <button type="button" className={`role-option ${portal === "admin" ? "active" : ""}`} onClick={() => setPortal("admin")} style={{ cursor: "pointer", textAlign: "left" }}>
              <ShieldCheck size={18} />
              <span>
                <b>Admin / Office</b>
                <small>Super Admin & Office Admin</small>
              </span>
              <i />
            </button>
            <button type="button" className={`role-option ${portal === "employee" ? "active" : ""}`} onClick={() => setPortal("employee")} style={{ cursor: "pointer", textAlign: "left" }}>
              <UserRound size={18} />
              <span>
                <b>Employee Login</b>
                <small>Faculty / Staff portal</small>
              </span>
            </button>
          </div>

          <label htmlFor="identifier">{portal === "employee" ? "Employee ID or Registered Email" : "Email or Employee ID"}</label>
          <input
            id="identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={portal === "employee" ? "Enter Employee ID (e.g. CW/ISL/022) or email" : "Enter your institute ID"}
            autoComplete="username"
            required
          />
          <label htmlFor="password">{portal === "employee" ? "Password (Mobile Number)" : "Password"}</label>
          <input
            id="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            placeholder={portal === "employee" ? "Enter your registered mobile number" : "Enter your password"}
            autoComplete="current-password"
            required
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="sign-in" type="submit" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle className="spin" size={18} /> Signing in…
              </>
            ) : (
              `Sign in to ${portal === "employee" ? "Employee Portal" : "Admin Workspace"}`
            )}
          </button>
          <p className="setup-note">
            {portal === "employee"
              ? "Employee login: use your Employee ID (or registered email) and your registered mobile number as password. Contact Super Admin if access is not working."
              : "Office/Admin access is controlled by Super Admin. Your role loads securely after sign-in."}
          </p>
          <div className="login-footer">
            © {new Date().getFullYear()} RCLD Islampur · Internal system
          </div>
        </form>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense fallback={null}><LoginPageContent /></Suspense>;
}
