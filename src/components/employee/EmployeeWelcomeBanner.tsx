"use client";

import { useEffect, useState } from "react";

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

export default function EmployeeWelcomeBanner(props: Props) {
  const [clock, setClock] = useState(() => istClockParts(new Date()));
  const [checkedIn, setCheckedIn] = useState(Boolean(props.initialPunchIn));
  const [checkedOut, setCheckedOut] = useState(Boolean(props.initialPunchOut));
  const [status, setStatus] = useState(props.initialStatus);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const timer = setInterval(() => setClock(istClockParts(new Date())), 1000);
    return () => clearInterval(timer);
  }, []);

  const punch = async (action: "punchIn" | "punchOut") => {
    setBusy(true);
    setMsg("");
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
        setStatus("Checked In");
      } else {
        setCheckedOut(true);
        setStatus("Checked Out");
      }
      setMsg(action === "punchIn" ? "Checked in successfully." : "Checked out successfully.");
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pillLabel = checkedOut ? "Checked Out" : checkedIn ? "Checked In · Check Out" : "Check In";

  return (
    <div className="panel" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
      <div>
        <span className="eyebrow">EMPLOYEE DASHBOARD</span>
        <h1 style={{ margin: "4px 0" }}>Welcome, {props.name}</h1>
        <p style={{ margin: 0, color: "var(--muted)", fontSize: 12 }}>
          {props.employeeCode} · {props.designation} · {props.department} · {clock.day}, {clock.date}
        </p>
        {msg && <small style={{ color: "#0f766e", fontWeight: 700 }}>{msg}</small>}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ textAlign: "right" }}>
          <div style={{ font: "800 20px Manrope, sans-serif", fontVariantNumeric: "tabular-nums", color: "#0f2745" }}>
            {clock.time}
          </div>
          <small style={{ color: "var(--muted)" }}>IST · Live · {status}</small>
        </div>
        <button
          type="button"
          className={checkedIn && !checkedOut ? "ghost-btn" : "primary-btn"}
          disabled={busy || checkedOut}
          onClick={() => void punch(checkedIn ? "punchOut" : "punchIn")}
          style={{ opacity: busy ? 0.6 : 1 }}
        >
          {busy ? "Saving…" : pillLabel}
        </button>
      </div>
    </div>
  );
}
