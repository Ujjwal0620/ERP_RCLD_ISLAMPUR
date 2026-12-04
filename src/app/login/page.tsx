"use client";
import { useState, type FormEvent } from "react";
import { ShieldCheck, LockKeyhole, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import BrandLogo from "@/components/BrandLogo";
export default function LoginPage() {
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
        body: JSON.stringify({ identifier, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to sign in.");
      router.replace(data.redirectTo || "/dashboard");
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
            A unified workspace for admissions, student records, fee management
            and daily institute operations.
          </p>
        </div>
        <div className="aside-foot">
          <ShieldCheck size={16} /> Secure staff access · Role-based permissions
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
          <p className="muted">Use your institute email or employee code.</p>
          <div className="role-options">
            <div className="role-option active">
              <ShieldCheck size={18} />
              <span>
                <b>Staff access</b>
                <small>Your assigned role loads securely</small>
              </span>
              <i />
            </div>
            <div className="role-option">
              <LockKeyhole size={18} />
              <span>
                <b>Protected sign-in</b>
                <small>Role is never selected by the browser</small>
              </span>
            </div>
          </div>
          <label htmlFor="identifier">Email or employee ID</label>
          <input
            id="identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Enter your institute ID"
            autoComplete="username"
            required
          />
          <label htmlFor="password">Password</label>
          <input
            id="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            placeholder="Enter your password"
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
              "Sign in securely"
            )}
          </button>
          <p className="setup-note">
            Access is created by your institute administrator. Contact the Super
            Admin if you need an account.
          </p>
          <div className="login-footer">
            © {new Date().getFullYear()} RCLD Islampur · Internal system
          </div>
        </form>
      </section>
    </main>
  );
}
