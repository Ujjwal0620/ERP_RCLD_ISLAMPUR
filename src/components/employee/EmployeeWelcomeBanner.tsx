"use client";

import { useEffect, useState } from "react";
import { Clock3, LogIn, LogOut, CheckCircle2, CalendarDays, BriefcaseBusiness, Building2, BadgeCheck } from "lucide-react";

type Props = {
  name: string;
  employeeCode: string;
  designation: string;
  department: string;
  initialStatus: string;
  initialPunchIn: string;
  initialPunchOut: string;
};

function istClockParts(now: Date) {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true,
  }).format(now);
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "long" }).format(now);
  return { date, time, day };
}

function istTimeLabel(value: string) {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export default function EmployeeWelcomeBanner(props: Props) {
  const [clock, setClock] = useState(() => istClockParts(new Date()));
  const [checkedIn, setCheckedIn] = useState(Boolean(props.initialPunchIn));
  const [checkedOut, setCheckedOut] = useState(Boolean(props.initialPunchOut));
  const [punchInAt, setPunchInAt] = useState(() => istTimeLabel(props.initialPunchIn));
  const [punchOutAt, setPunchOutAt] = useState(() => istTimeLabel(props.initialPunchOut));
  const [status, setStatus] = useState(props.initialStatus);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setClock(istClockParts(new Date())), 1000);
    return () => clearInterval(timer);
  }, []);

  const punch = async (action: "punchIn" | "punchOut") => {
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch("/api/employee-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Attendance action failed.");
      if (action === "punchIn") {
        setCheckedIn(true);
        setPunchInAt(istTimeLabel(String(data.record?.punchIn || new Date().toISOString())));
        setStatus("Checked In");
        setToast({ text: "Checked in successfully. Have a productive day!", ok: true });
      } else {
        setCheckedOut(true);
        setPunchOutAt(istTimeLabel(String(data.record?.punchOut || new Date().toISOString())));
        setStatus("Checked Out");
        setToast({ text: "Checked out successfully. See you tomorrow!", ok: true });
      }
    } catch (err) {
      setToast({ text: err instanceof Error ? err.message : "Unable to update attendance.", ok: false });
    } finally {
      setBusy(false);
    }
  };

  const pillLabel = checkedOut ? "Checked Out" : checkedIn ? "Check Out" : "Check In";

  return (
    <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-[#102a43] via-[#1b3f66] to-[#0f766e] p-5 text-white shadow-sm sm:p-6">
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-5">
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-sky-100">
            <BadgeCheck size={13} /> Employee Dashboard
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">Welcome, {props.name}</h1>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-semibold text-sky-100">
            {props.employeeCode ? <span className="inline-flex items-center gap-1.5"><BadgeCheck size={13} /> {props.employeeCode}</span> : null}
            <span className="inline-flex items-center gap-1.5"><BriefcaseBusiness size={13} /> {props.designation || "Employee"}</span>
            <span className="inline-flex items-center gap-1.5"><Building2 size={13} /> {props.department || "RCLD Islampur"}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarDays size={13} /> {clock.day}, {clock.date}</span>
          </div>
          {toast ? (
            <div role="status" className={`mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-bold ${toast.ok ? "bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-300/40" : "bg-red-500/20 text-red-100 ring-1 ring-red-300/40"}`}>
              <CheckCircle2 size={14} /> {toast.text}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-white/10 p-4 ring-1 ring-white/20 backdrop-blur">
          <div className="text-right">
            <div className="flex items-center justify-end gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-200">
              <Clock3 size={13} /> IST · Live
            </div>
            <div className="mt-0.5 text-2xl font-extrabold tabular-nums tracking-tight sm:text-3xl">{clock.time}</div>
            <div className="mt-0.5 text-[11px] font-semibold text-sky-100">{status}</div>
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={busy || checkedOut}
              onClick={() => void punch(checkedIn ? "punchOut" : "punchIn")}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60 ${
                checkedOut
                  ? "bg-white/15 text-white"
                  : checkedIn
                    ? "bg-white text-[#102a43] hover:bg-sky-50"
                    : "bg-emerald-400 text-[#062e26] hover:bg-emerald-300"
              }`}
            >
              {busy ? "Saving…" : checkedOut ? <LogOut size={16} /> : checkedIn ? <LogOut size={16} /> : <LogIn size={16} />}
              {pillLabel}
            </button>
            <div className="text-center text-[10px] font-semibold text-sky-100">
              {punchInAt ? `In ${punchInAt}` : "Not checked in yet"}
              {punchOutAt ? ` · Out ${punchOutAt}` : ""}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
