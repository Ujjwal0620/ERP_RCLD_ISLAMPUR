"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, BookOpen, ListTodo, CalendarDays, UserRound,
  ShieldCheck, Menu, X, LogOut, Clock3, PanelLeftClose, PanelLeftOpen,
} from "lucide-react";
import BrandLogo from "@/components/BrandLogo";

export type EmployeeNavItem = {
  href: string;
  label: string;
  icon: "dashboard" | "batches" | "tasks" | "attendance" | "profile" | "module";
};

const ICONS = {
  dashboard: LayoutDashboard,
  batches: BookOpen,
  tasks: ListTodo,
  attendance: CalendarDays,
  profile: UserRound,
  module: ShieldCheck,
} as const;

function istClock(now: Date) {
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true,
  }).format(now);
  const date = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "short", day: "2-digit", month: "short", year: "numeric",
  }).format(now);
  return { time, date };
}

export default function EmployeeShell({
  user,
  primaryNav,
  extraNav,
  children,
}: {
  user: { name: string; employeeCode: string };
  primaryNav: EmployeeNavItem[];
  extraNav: EmployeeNavItem[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [clock, setClock] = useState(() => istClock(new Date()));
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setClock(istClock(new Date())), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { setDrawerOpen(false); }, [pathname]);

  const currentLabel = useMemo(() => {
    const all = [...primaryNav, ...extraNav];
    const exact = all.find((item) => item.href === pathname);
    if (exact) return exact.label;
    const prefix = all
      .filter((item) => item.href !== "/employee" && pathname.startsWith(item.href))
      .sort((a, b) => b.href.length - a.href.length)[0];
    return prefix?.label || "My Workspace";
  }, [pathname, primaryNav, extraNav]);

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login?portal=employee");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  function renderNav(items: EmployeeNavItem[], compact: boolean) {
    return items.map((item) => {
      const Icon = ICONS[item.icon] || ShieldCheck;
      const active = item.href === "/employee" ? pathname === "/employee" : pathname.startsWith(item.href);
      return (
        <Link
          key={item.href}
          href={item.href}
          title={compact ? item.label : undefined}
          className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
            active
              ? "bg-white text-[#102a43] shadow-sm ring-1 ring-white/60"
              : "text-sky-100/90 hover:bg-white/10 hover:text-white"
          } ${compact ? "justify-center px-2" : ""}`}
        >
          <Icon size={18} className={active ? "text-[#1d4ed8]" : "text-sky-200"} />
          {!compact ? <span className="truncate">{item.label}</span> : null}
        </Link>
      );
    });
  }

  const sidebarContent = (compact: boolean) => (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#0b2239] via-[#102a43] to-[#153455] text-white">
      <div className={`flex items-center gap-2 border-b border-white/10 px-4 py-4 ${compact ? "justify-center" : ""}`}>
        <Link href="/employee" className="flex min-w-0 items-center gap-2.5" title="RCLD Islampur Employee Portal">
          <BrandLogo compact />
          {!compact ? <span className="min-w-0"><b className="block truncate text-sm font-extrabold tracking-wide">RCLD ISLAMPUR</b><small className="block text-[10px] font-bold uppercase tracking-[0.16em] text-sky-300">Employee Portal</small></span> : null}
        </Link>
        <button type="button" onClick={() => setDrawerOpen(false)} className="ml-auto rounded-lg p-1 text-sky-200 hover:bg-white/10 lg:hidden" aria-label="Close navigation">
          <X size={18} />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        <div>
          {!compact ? <div className="mb-2 px-3 text-[10px] font-extrabold uppercase tracking-[0.16em] text-sky-300/80">My Workspace</div> : null}
          <div className="space-y-1">{renderNav(primaryNav, compact)}</div>
        </div>
        {extraNav.length > 0 ? (
          <div>
            {!compact ? <div className="mb-2 px-3 text-[10px] font-extrabold uppercase tracking-[0.16em] text-sky-300/80">Assigned Modules</div> : null}
            <div className="space-y-1">{renderNav(extraNav, compact)}</div>
          </div>
        ) : null}
      </nav>

      <div className={`border-t border-white/10 p-3 ${compact ? "flex flex-col items-center gap-2" : "flex items-center gap-3"}`}>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500/25 text-sm font-extrabold text-white ring-1 ring-sky-300/40">
          {user.name.slice(0, 1).toUpperCase()}
        </div>
        {!compact ? <div className="min-w-0 flex-1"><b className="block truncate text-xs font-bold">{user.name}</b><small className="block truncate text-[11px] text-sky-300">Employee · {user.employeeCode || "RCLD"}</small></div> : null}
        <button
          type="button"
          onClick={() => void signOut()}
          disabled={signingOut}
          title="Sign out"
          aria-label="Sign out"
          className="rounded-lg p-2 text-sky-200 transition hover:bg-red-500/20 hover:text-white disabled:opacity-50"
        >
          <LogOut size={17} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f1f5f9] text-slate-900">
      {drawerOpen ? <div className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" onClick={() => setDrawerOpen(false)} /> : null}

      <aside className={`fixed inset-y-0 left-0 z-50 w-64 transform transition-transform duration-200 lg:translate-x-0 ${drawerOpen ? "translate-x-0" : "-translate-x-full"} ${collapsed ? "lg:w-20" : ""}`}>
        {sidebarContent(collapsed)}
      </aside>

      <div className={`flex min-h-screen flex-col transition-[padding] duration-200 ${collapsed ? "lg:pl-20" : "lg:pl-64"}`}>
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setDrawerOpen(true)} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden" aria-label="Open navigation">
              <Menu size={18} />
            </button>
            <button type="button" onClick={() => setCollapsed((v) => !v)} className="hidden rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:inline-flex" aria-label="Collapse or expand navigation">
              {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-blue-600">RCLD Islampur · Employee Portal</div>
              <div className="truncate text-sm font-extrabold text-[#102a43] sm:text-base">{currentLabel}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 sm:flex">
              <Clock3 size={14} className="text-blue-600" />
              <span className="tabular-nums">{clock.time}</span>
              <span className="font-medium text-slate-500">IST</span>
            </div>
            <div className="hidden text-right text-[11px] font-semibold text-slate-500 md:block">{clock.date}</div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Secure session
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
