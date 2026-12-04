"use client";

import { useState } from "react";
import { istDateKey } from "@/lib/ist-date";
import {
  exportFileName,
  rangeHeading,
  type DashboardExportType,
  type ExportRange,
} from "@/lib/export/export-labels";
import { buildPaymentListFilename } from "@/lib/export/payment-list-export";

type DateMode = "day" | "range";
type Busy = DashboardExportType | null;
type Notice = { tone: "ok" | "warn"; text: string };

const today = () => istDateKey(new Date());

const BUTTONS: Array<{ type: DashboardExportType; label: string }> = [
  { type: "admissions", label: "Export Admissions (.xlsx)" },
  { type: "payments", label: "Export Payments (.xlsx)" },
  { type: "both", label: "Export Both (.xlsx)" },
];

function filenameFrom(response: Response): string | null {
  const header = response.headers.get("content-disposition") ?? "";
  const match = header.match(/filename="?([^";]+)"?/i);
  return match ? match[1] : null;
}

export default function DashboardExportPanel() {
  const [mode, setMode] = useState<DateMode>("day");
  const [day, setDay] = useState(today);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState<Busy>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const range: ExportRange = mode === "day" ? { from: day, to: day } : { from, to };
  const heading = rangeHeading(range);

  async function run(type: DashboardExportType) {
    if (busy) return;
    setNotice(null);
    if (!range.from || !range.to) {
      setNotice({ tone: "warn", text: "Pick a date first." });
      return;
    }
    if (range.to < range.from) {
      setNotice({ tone: "warn", text: "The 'To' date cannot be before the 'From' date." });
      return;
    }

    // Payments export uses the dedicated Student Payment List endpoint with the styled layout.
    if (type === "payments") {
      setBusy(type);
      try {
        const query = new URLSearchParams({ from: range.from, to: range.to });
        const response = await fetch(`/api/exports/payment-list?${query.toString()}`, {
          headers: { accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        });
        const contentType = response.headers.get("content-type") ?? "";
        if (!response.ok || !contentType.includes("spreadsheet")) {
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          const error = payload?.error ?? "";
          if (error === "NO_RECORDS") {
            setNotice({ tone: "warn", text: `No payment records found for ${heading}.` });
          } else if (error === "UNAUTHENTICATED") {
            setNotice({ tone: "warn", text: "Your session expired. Sign in and retry." });
          } else if (error === "FORBIDDEN") {
            setNotice({ tone: "warn", text: "You do not have permission to export this data." });
          } else {
            setNotice({ tone: "warn", text: "Export failed. Please try again." });
          }
          return;
        }

        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = filenameFrom(response) ?? buildPaymentListFilename(rangeHeading(range));
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
        setNotice({ tone: "ok", text: `Downloaded ${link.download}` });
      } catch {
        setNotice({ tone: "warn", text: "Export failed. Check your connection and retry." });
      } finally {
        setBusy(null);
      }
      return;
    }

    // Admissions and "both" continue to use the existing dashboard exports endpoint.
    setBusy(type);
    try {
      const query = new URLSearchParams({ type, from: range.from, to: range.to });
      const response = await fetch(`/api/dashboard/exports?${query.toString()}`, {
        headers: { accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      });
      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok || !contentType.includes("spreadsheet")) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        const error = payload?.error ?? "";
        if (error === "NO_RECORDS") {
          const what = type === "admissions" ? "admissions" : "admission or payment";
          setNotice({ tone: "warn", text: `No ${what} records found for ${heading}.` });
        } else if (error === "UNAUTHENTICATED") {
          setNotice({ tone: "warn", text: "Your session expired. Sign in and retry." });
        } else if (error === "FORBIDDEN") {
          setNotice({ tone: "warn", text: "You do not have permission to export this data." });
        } else {
          setNotice({ tone: "warn", text: "Export failed. Please try again." });
        }
        return;
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filenameFrom(response) ?? exportFileName(type, range);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
      setNotice({ tone: "ok", text: `Downloaded ${link.download}` });
    } catch {
      setNotice({ tone: "warn", text: "Export failed. Check your connection and retry." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="dashboard-export" aria-label="Export student sheets">
      <div className="dashboard-export-head">
        <div>
          <span className="eyebrow">EXCEL DOWNLOADS</span>
          <h3>Admissions &amp; payments</h3>
        </div>
        <div className="dashboard-export-modes" role="group" aria-label="Date selection mode">
          <button
            type="button"
            className={mode === "day" ? "active" : ""}
            aria-pressed={mode === "day"}
            onClick={() => setMode("day")}
          >
            Single date
          </button>
          <button
            type="button"
            className={mode === "range" ? "active" : ""}
            aria-pressed={mode === "range"}
            onClick={() => setMode("range")}
          >
            Date range
          </button>
        </div>
      </div>

      <div className="dashboard-export-dates">
        {mode === "day" ? (
          <label className="dashboard-export-field">
            <span>Date</span>
            <input type="date" value={day} max={today()} onChange={(event) => setDay(event.target.value)} />
          </label>
        ) : (
          <>
            <label className="dashboard-export-field">
              <span>From</span>
              <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="dashboard-export-field">
              <span>To</span>
              <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </label>
          </>
        )}
        <p className="dashboard-export-range">{heading}</p>
      </div>

      <div className="dashboard-export-actions">
        {BUTTONS.map((button) => (
          <button
            key={button.type}
            type="button"
            className={`export-button${button.type === "both" ? " subtle" : ""}`}
            disabled={busy !== null}
            aria-busy={busy === button.type}
            onClick={() => run(button.type)}
          >
            {busy === button.type ? <span className="export-spinner" aria-hidden="true" /> : null}
            {busy === button.type ? "Preparing…" : button.label}
          </button>
        ))}
      </div>

      {notice ? (
        <p className={notice.tone === "ok" ? "toast-message" : "form-error"} role="status" aria-live="polite">
          {notice.text}
        </p>
      ) : null}
    </section>
  );
}
