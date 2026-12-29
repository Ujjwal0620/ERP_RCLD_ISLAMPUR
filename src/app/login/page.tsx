"use client";
import { Suspense, useState, type FormEvent } from "react";
import { ShieldCheck, LockKeyhole, LoaderCircle, UserRound, GraduationCap, AlertCircle } from "lucide-react";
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
    <main className="min-h-screen bg-[#f1f5f9] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0b2239] via-[#102a43] to-[#0f766e] p-10 text-white lg:flex">
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -left-20 -top-20 h-72 w-72 rounded-full bg-sky-400/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <BrandLogo />
          <div>
            <strong className="block text-lg font-extrabold tracking-wide">RCLD ISLAMPUR</strong>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-300">Institute ERP</span>
          </div>
        </div>
        <div className="relative max-w-lg">
          <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-sky-100">Institute Operations</span>
          <h1 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight xl:text-5xl">
            Everything connected.<br /><em className="not-italic text-sky-200">One institute.</em>
          </h1>
          <p className="mt-5 text-sm leading-relaxed text-sky-100">
            A unified workspace for admissions, students, batches, fees, attendance, tasks and daily institute operations.
          </p>
        </div>
        <div className="relative inline-flex items-center gap-2 text-xs font-semibold text-sky-200">
          <ShieldCheck size={16} /> Secure role-based access · Super Admin controlled
        </div>
      </section>

      <section className="flex min-h-screen items-center justify-center px-4 py-8 sm:px-8">
        <form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3 lg:hidden">
            <BrandLogo compact />
            <strong className="text-base font-extrabold tracking-wide text-[#102a43]">RCLD ISLAMPUR</strong>
          </div>
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-blue-600">Welcome Back</span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#102a43]">Sign in to your workspace</h2>
            <p className="mt-1 text-xs font-semibold text-slate-500">Use the correct portal for your account type.</p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => { setPortal("admin"); setError(""); }} className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${portal === "admin" ? "border-blue-600 bg-blue-50 ring-2 ring-blue-100" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <ShieldCheck size={18} className={portal === "admin" ? "text-blue-700" : "text-slate-500"} />
              <span className="min-w-0">
                <b className="block text-xs font-extrabold text-[#102a43]">Admin / Office</b>
                <small className="block truncate text-[10px] font-semibold text-slate-500">Super Admin &amp; Office Admin</small>
              </span>
            </button>
            <button type="button" onClick={() => { setPortal("employee"); setError(""); }} className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${portal === "employee" ? "border-blue-600 bg-blue-50 ring-2 ring-blue-100" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <UserRound size={18} className={portal === "employee" ? "text-blue-700" : "text-slate-500"} />
              <span className="min-w-0">
                <b className="block text-xs font-extrabold text-[#102a43]">Employee Login</b>
                <small className="block truncate text-[10px] font-semibold text-slate-500">Faculty / Staff portal</small>
              </span>
            </button>
          </div>

          <label htmlFor="identifier" className="flex flex-col gap-1.5 text-xs font-bold text-slate-600">
            {portal === "employee" ? "Employee ID or Registered Email" : "Email or Employee ID"}
            <input
              id="identifier"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={portal === "employee" ? "Employee ID (e.g. CW/ISL/022) or email" : "Enter your institute ID"}
              autoComplete="username"
              required
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-[#102a43] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label htmlFor="password" className="flex flex-col gap-1.5 text-xs font-bold text-slate-600">
            {portal === "employee" ? "Password (Registered Mobile Number)" : "Password"}
            <div className="relative">
              <input
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                placeholder={portal === "employee" ? "Enter your registered mobile number" : "Enter your password"}
                autoComplete="current-password"
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 pr-10 text-sm font-semibold text-[#102a43] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <LockKeyhole size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
            </div>
          </label>

          {error ? <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-bold text-red-700"><AlertCircle size={15} className="mt-0.5 shrink-0" /> {error}</div> : null}

          <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#102a43] px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#1e4976] disabled:cursor-not-allowed disabled:opacity-60">
            {busy ? <><LoaderCircle size={17} className="animate-spin" /> Signing in…</> : `Sign in to ${portal === "employee" ? "Employee Portal" : "Admin Workspace"}`}
          </button>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[11px] font-semibold leading-relaxed text-slate-600">
            {portal === "employee"
              ? "Employee login: use your Employee ID (or registered email) and your registered mobile number as password. Contact Super Admin if access is not working."
              : "Office/Admin access is controlled by Super Admin. Your role loads securely after sign-in."}
          </div>
          <div className="flex items-center justify-center gap-1.5 border-t border-slate-100 pt-4 text-[11px] font-semibold text-slate-400">
            <GraduationCap size={13} /> © {new Date().getFullYear()} RCLD Islampur · Internal system
          </div>
        </form>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense fallback={null}><LoginPageContent /></Suspense>;
}
