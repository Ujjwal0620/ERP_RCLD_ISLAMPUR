"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatINR, formatNumber } from "@/lib/format";
import { istDateKey } from "@/lib/ist-date";

/* ------------------------------------------------------------------ types */

type Mode = "day" | "range";
type Tab = "payments" | "admissions" | "days";

type ReportColumn = { key: string; label: string; numeric?: boolean };

type AdmissionRow = {
  id: string;
  slNo: number;
  dateKey: string;
  stCode: string;
  name: string;
  sex: string;
  father: string;
  phone: string;
  course: string;
  regNo: string;
};

type PaymentRow = {
  id: string;
  slNo: number;
  dateKey: string;
  stCode: string;
  name: string;
  course: string;
  mrNo: string;
  paymentMode: string;
  transactionId: string;
  admissionFee: number;
  installmentFee: number;
  othersText: string;
  total: number;
  otherFees: Record<string, number>;
};

type DayRow = {
  date: string;
  admissionCount: number;
  paymentCount: number;
  totalCollected: number;
  lateFine: number;
  cashTotal: number;
  onlineUpiTotal: number;
  otherModeTotal: number;
};

type Report = {
  meta: {
    mode: Mode;
    startDateIST: string;
    endDateIST: string;
    totalDays: number;
    courses: string[];
    generatedAt: string;
  };
  summary: {
    totalAdmissions: number;
    totalAdmissionFeesCollected: number;
    totalPaymentTransactions: number;
    totalCollectionAmount: number;
    totalLateFineCollected: number;
    paymentModeBreakdown: Array<{ mode: string; count: number; amount: number }>;
  };
  dayWiseBreakdown: DayRow[];
  dayWiseGrandTotal: Omit<DayRow, "date">;
  admissions: {
    columns: ReportColumn[];
    rows: AdmissionRow[];
    totals: { label: string; count: number };
  };
  payments: {
    columns: ReportColumn[];
    rows: PaymentRow[];
    totals: {
      label: string;
      count: number;
      admissionFee: number;
      installmentFee: number;
      otherFees: number;
      total: number;
      lateFine: number;
    };
  };
};

/* ---------------------------------------------------------------- helpers */

const pad = (value: number) => String(value).padStart(2, "0");

function addDays(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * 86400000)
    .toISOString()
    .slice(0, 10);
}

function monthWindow(key: string): { first: string; last: string } {
  const [year, month] = key.split("-").map(Number);
  const first = `${year}-${pad(month)}-01`;
  const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { first, last };
}

function slashDate(key: string): string {
  const [year, month, day] = String(key ?? "").split("-");
  if (!year || !month || !day) return String(key ?? "");
  return `${day}/${month}/${year}`;
}

function rangeLabel(report: Report): string {
  const { startDateIST, endDateIST } = report.meta;
  return startDateIST === endDateIST
    ? slashDate(startDateIST)
    : `${slashDate(startDateIST)} – ${slashDate(endDateIST)}`;
}

function messageFor(error: string): string {
  if (error === "UNAUTHENTICATED") return "Your session expired. Sign in again to load the report.";
  if (error === "FORBIDDEN") return "You do not have permission to view admission and payment reports.";
  if (error === "NO_RECORDS") return "No records found for the selected dates.";
  return error || "Could not load the report.";
}

const todayKey = () => istDateKey(new Date());

/* ----------------------------------------------------------------- styles */

const PANEL = "rounded-2xl border border-slate-200 bg-white shadow-sm";
const BUTTON =
  "inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const PRIMARY =
  "inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50";
const INPUT =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
const LABEL = "mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500";
const TH =
  "sticky top-0 z-20 whitespace-nowrap border-b border-slate-300 bg-slate-100 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600";
const TD = "whitespace-nowrap border-b border-slate-100 px-3 py-2 text-sm text-slate-700";

/* -------------------------------------------------------------- component */

export default function DailyReportPanel() {
  const today = todayKey();
  const [mode, setMode] = useState<Mode>("day");
  const [day, setDay] = useState(today);
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState("");
  const [course, setCourse] = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [tab, setTab] = useState<Tab>("payments");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [showAll, setShowAll] = useState(false);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    params.set("mode", mode);
    if (mode === "day") {
      params.set("date", day);
    } else {
      params.set("startDate", from);
      params.set("endDate", to);
    }
    if (course) params.set("course", course);
    if (paymentMode) params.set("paymentMode", paymentMode);
    if (search.trim()) params.set("search", search.trim());
    return params.toString();
  }, [mode, day, from, to, course, paymentMode, search]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError("");
      fetch(`/api/dashboard/daily-report?${query}`, {
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (response) => {
          const payload = (await response.json().catch(() => null)) as
            | (Report & { ok: boolean; error?: string })
            | null;
          if (!response.ok || !payload?.ok) {
            throw new Error(payload?.error || "REPORT_FAILED");
          }
          setReport(payload);
        })
        .catch((cause: unknown) => {
          if (cause instanceof DOMException && cause.name === "AbortError") return;
          setError(messageFor(cause instanceof Error ? cause.message : "REPORT_FAILED"));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const changeMode = useCallback((next: Mode) => {
    setMode(next);
    setTab(next === "range" ? "days" : "payments");
  }, []);

  const drillDown = useCallback((date: string) => {
    setMode("day");
    setDay(date);
    setTab("payments");
  }, []);

  const applyPreset = useCallback((preset: "yesterday" | "7days" | "month" | "lastMonth") => {
    const base = todayKey();
    if (preset === "yesterday") {
      const value = addDays(base, -1);
      setFrom(value);
      setTo(value);
    } else if (preset === "7days") {
      setFrom(addDays(base, -6));
      setTo(base);
    } else if (preset === "month") {
      setFrom(monthWindow(base).first);
      setTo(base);
    } else {
      const previous = addDays(monthWindow(base).first, -1);
      const window = monthWindow(previous);
      setFrom(window.first);
      setTo(window.last);
    }
  }, []);

  async function download() {
    if (exporting) return;
    setExportError("");
    setExporting(true);
    try {
      const sheet = tab === "admissions" ? "admissions" : tab === "days" ? "all" : "payments";
      const response = await fetch(
        `/api/dashboard/daily-report/export?${query}&sheet=${sheet}`,
        { cache: "no-store" },
      );
      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok || !contentType.includes("spreadsheet")) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error || "EXPORT_FAILED");
      }
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") ?? "";
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename =
        match?.[1] ??
        (mode === "day" ? `RCLD_Report_${day}.xlsx` : `RCLD_Report_${from}_to_${to}.xlsx`);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
    } catch (cause) {
      setExportError(messageFor(cause instanceof Error ? cause.message : "EXPORT_FAILED"));
    } finally {
      setExporting(false);
    }
  }

  const payments = report?.payments.rows ?? [];
  const admissions = report?.admissions.rows ?? [];
  const days = report?.dayWiseBreakdown ?? [];
  const activeRows =
    tab === "payments" ? payments.length : tab === "admissions" ? admissions.length : days.length;
  const visible = showAll ? activeRows : Math.min(activeRows, 100);
  const activeLabel = report ? rangeLabel(report) : "";

  return (
    <section className={`${PANEL} mt-6 overflow-hidden`} aria-label="Day-wise admission and payment report">
      {/* ---------------------------------------------------------- header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white p-5 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-600">
            Day-wise report / Excel parity
          </p>
          <h2 className="mt-1 text-xl font-bold text-slate-900">
            Student admissions &amp; fee collections
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {report ? (
              <>
                {activeLabel} · {formatNumber(report.meta.totalDays)}{" "}
                {report.meta.totalDays === 1 ? "day" : "days"} ·{" "}
                {formatNumber(report.summary.totalAdmissions)} admissions ·{" "}
                {formatNumber(report.summary.totalPaymentTransactions)} receipts
              </>
            ) : (
              "Loading live records from MongoDB…"
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
            {(["day", "range"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => changeMode(option)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                  mode === option
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {option === "day" ? "Day wise" : "Date range"}
              </button>
            ))}
          </div>
          <button type="button" className={PRIMARY} disabled={exporting} onClick={() => void download()}>
            {exporting ? "Preparing…" : "Export this view (.xlsx)"}
          </button>
        </div>
      </div>

      {/* --------------------------------------------------------- filters */}
      <div className="border-b border-slate-200 p-5">
        <div className="flex flex-wrap items-end gap-3">
          {mode === "day" ? (
            <div className="flex items-end gap-2">
              <div>
                <label className={LABEL} htmlFor="daily-report-date">
                  Date (IST)
                </label>
                <input
                  id="daily-report-date"
                  type="date"
                  className={`${INPUT} w-44`}
                  value={day}
                  max={todayKey()}
                  onChange={(event) => event.target.value && setDay(event.target.value)}
                />
              </div>
              <button type="button" className={BUTTON} onClick={() => setDay(addDays(day, -1))}>
                ← Prev day
              </button>
              <button type="button" className={BUTTON} onClick={() => setDay(todayKey())}>
                Today
              </button>
              <button
                type="button"
                className={BUTTON}
                disabled={day >= todayKey()}
                onClick={() => setDay(addDays(day, 1))}
              >
                Next day →
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className={LABEL} htmlFor="daily-report-from">
                  From
                </label>
                <input
                  id="daily-report-from"
                  type="date"
                  className={`${INPUT} w-40`}
                  value={from}
                  max={to}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (!next) return;
                    setFrom(next);
                    if (next > to) setTo(next);
                  }}
                />
              </div>
              <div>
                <label className={LABEL} htmlFor="daily-report-to">
                  To
                </label>
                <input
                  id="daily-report-to"
                  type="date"
                  className={`${INPUT} w-40`}
                  value={to}
                  min={from}
                  max={todayKey()}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (!next) return;
                    setTo(next);
                    if (next < from) setFrom(next);
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-2 pb-0.5">
                <button type="button" className={BUTTON} onClick={() => applyPreset("yesterday")}>
                  Yesterday
                </button>
                <button type="button" className={BUTTON} onClick={() => applyPreset("7days")}>
                  Last 7 days
                </button>
                <button type="button" className={BUTTON} onClick={() => applyPreset("month")}>
                  This month
                </button>
                <button type="button" className={BUTTON} onClick={() => applyPreset("lastMonth")}>
                  Last month
                </button>
              </div>
            </div>
          )}

          <div className="min-w-[220px] flex-1">
            <label className={LABEL} htmlFor="daily-report-search">
              Search
            </label>
            <input
              id="daily-report-search"
              type="search"
              className={INPUT}
              placeholder="Student name, ID, mobile or receipt no."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div>
            <label className={LABEL} htmlFor="daily-report-course">
              Course
            </label>
            <select
              id="daily-report-course"
              className={`${INPUT} w-52`}
              value={course}
              onChange={(event) => setCourse(event.target.value)}
            >
              <option value="">All courses</option>
              {(report?.meta.courses ?? []).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={LABEL} htmlFor="daily-report-mode-filter">
              Payment mode
            </label>
            <select
              id="daily-report-mode-filter"
              className={`${INPUT} w-40`}
              value={paymentMode}
              onChange={(event) => setPaymentMode(event.target.value)}
            >
              <option value="">All modes</option>
              <option value="CASH">Cash</option>
              <option value="ONLINE">Online / UPI</option>
            </select>
          </div>
        </div>

        {error ? (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
            {error}
          </p>
        ) : null}
        {exportError ? (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status">
            {exportError}
          </p>
        ) : null}
      </div>

      {/* ------------------------------------------------------------- KPIs */}
      <div className="grid gap-3 border-b border-slate-200 p-5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Admissions",
            value: formatNumber(report?.summary.totalAdmissions ?? 0),
            note: `${formatINR(report?.summary.totalAdmissionFeesCollected ?? 0)} admission fees collected`,
          },
          {
            label: "Total payments collected",
            value: formatINR(report?.summary.totalCollectionAmount ?? 0),
            note: `${formatNumber(report?.summary.totalPaymentTransactions ?? 0)} receipts`,
          },
          {
            label: "Payment mode split",
            value: formatINR(
              (report?.summary.paymentModeBreakdown ?? [])
                .filter((bucket) => bucket.mode === "CASH")
                .reduce((sum, bucket) => sum + bucket.amount, 0),
            ),
            note: `Online / UPI ${formatINR(
              (report?.summary.paymentModeBreakdown ?? [])
                .filter((bucket) => bucket.mode !== "CASH")
                .reduce((sum, bucket) => sum + bucket.amount, 0),
            )}`,
          },
          {
            label: "Late fine collected",
            value: formatINR(report?.summary.totalLateFineCollected ?? 0),
            note: "Included in the collection total",
          },
        ].map((card) => (
          <article key={card.label} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{card.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{card.value}</p>
            <p className="mt-1 text-xs text-slate-500">{card.note}</p>
          </article>
        ))}
      </div>

      {/* ------------------------------------------------------------- tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 px-5 pt-4">
        {(
          [
            { key: "payments", label: `Payments Register (${formatNumber(payments.length)})` },
            { key: "admissions", label: `Student Admissions (${formatNumber(admissions.length)})` },
            { key: "days", label: `Day-Wise Summary (${formatNumber(days.length)})` },
          ] as Array<{ key: Tab; label: string }>
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`-mb-px rounded-t-lg border-b-2 px-4 py-2 text-sm font-semibold transition ${
              tab === item.key
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {item.label}
          </button>
        ))}
        <div className="ml-auto pb-2">
          {activeRows > 100 ? (
            <button
              type="button"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? "Show first 100 rows" : `Show all ${formatNumber(activeRows)} rows`}
            </button>
          ) : null}
        </div>
      </div>

      {/* ----------------------------------------------------------- tables */}
      <div className="p-5">
        {loading && !report ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading report">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-10 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : tab === "payments" ? (
          payments.length ? (
            <>
              <div className="max-h-[520px] overflow-auto rounded-xl border border-slate-200">
                <table className="min-w-full border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr>
                      {report?.payments.columns.map((column, index) => (
                        <th
                          key={column.key}
                          className={`${TH} ${index === 0 ? "sticky left-0 z-30" : ""} ${
                            column.numeric ? "text-right" : ""
                          }`}
                        >
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {payments.slice(0, visible).map((row) => (
                      <tr key={row.id} className="group">
                        {report?.payments.columns.map((column, index) => {
                          const numeric = Boolean(column.numeric);
                          const value =
                            column.key === "dateKey"
                              ? slashDate(row.dateKey)
                              : column.key === "othersText"
                                ? row.othersText || "—"
                                : (row[column.key as keyof PaymentRow] as string | number);
                          return (
                            <td
                              key={column.key}
                              className={`${TD} ${
                                index === 0 ? "sticky left-0 z-10 bg-white group-hover:bg-slate-50" : ""
                              } ${numeric ? "text-right tabular-nums" : ""} ${
                                column.key === "othersText" ? "whitespace-pre-line" : ""
                              }`}
                            >
                              {typeof value === "number" && numeric
                                ? column.key === "slNo"
                                  ? formatNumber(value)
                                  : formatINR(value)
                                : String(value ?? "") || "—"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      {report?.payments.columns.map((column, index) => {
                        const totals = report.payments.totals;
                        let content = "";
                        if (index === 0) content = "TOTAL";
                        else if (column.key === "stCode") content = `${formatNumber(totals.count)} receipts`;
                        else if (column.key === "admissionFee") content = formatINR(totals.admissionFee);
                        else if (column.key === "installmentFee") content = formatINR(totals.installmentFee);
                        else if (column.key === "othersText") content = formatINR(totals.otherFees);
                        else if (column.key === "total") content = formatINR(totals.total);
                        return (
                          <td
                            key={column.key}
                            className={`sticky bottom-0 z-20 whitespace-nowrap border-t-2 border-slate-300 bg-amber-50 px-3 py-2 text-sm font-bold text-slate-800 ${
                              index === 0 ? "left-0 z-30" : ""
                            } ${column.numeric ? "text-right tabular-nums" : ""}`}
                          >
                            {content}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>
              {!showAll && payments.length > visible ? (
                <p className="mt-2 text-xs text-slate-500">
                  Showing {formatNumber(visible)} of {formatNumber(payments.length)} rows. Export always
                  includes all rows.
                </p>
              ) : null}
            </>
          ) : (
            <EmptyState
              loading={loading}
              text={`No payments recorded for ${activeLabel}.`}
            />
          )
        ) : tab === "admissions" ? (
          admissions.length ? (
            <>
              <div className="max-h-[520px] overflow-auto rounded-xl border border-slate-200">
                <table className="min-w-full border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr>
                      {report?.admissions.columns.map((column, index) => (
                        <th
                          key={column.key}
                          className={`${TH} ${index === 0 ? "sticky left-0 z-30" : ""} ${
                            column.numeric ? "text-right" : ""
                          }`}
                        >
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {admissions.slice(0, visible).map((row) => (
                      <tr key={row.id} className="group">
                        {report?.admissions.columns.map((column, index) => {
                          const value = row[column.key as keyof AdmissionRow] as string | number;
                          return (
                            <td
                              key={column.key}
                              className={`${TD} ${
                                index === 0 ? "sticky left-0 z-10 bg-white group-hover:bg-slate-50" : ""
                              } ${column.numeric ? "text-right tabular-nums" : ""}`}
                            >
                              {typeof value === "number" ? formatNumber(value) : String(value ?? "") || "—"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      {report?.admissions.columns.map((column, index) => (
                        <td
                          key={column.key}
                          className={`sticky bottom-0 z-20 whitespace-nowrap border-t-2 border-slate-300 bg-amber-50 px-3 py-2 text-sm font-bold text-slate-800 ${
                            index === 0 ? "left-0 z-30" : ""
                          } ${column.numeric ? "text-right tabular-nums" : ""}`}
                        >
                          {index === 0
                            ? "TOTAL"
                            : column.key === "stCode"
                              ? `${formatNumber(report?.admissions.totals.count ?? 0)} students`
                              : ""}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
              {!showAll && admissions.length > visible ? (
                <p className="mt-2 text-xs text-slate-500">
                  Showing {formatNumber(visible)} of {formatNumber(admissions.length)} rows. Export always
                  includes all rows.
                </p>
              ) : null}
            </>
          ) : (
            <EmptyState loading={loading} text={`No admissions recorded for ${activeLabel}.`} />
          )
        ) : days.length ? (
          <div className="max-h-[520px] overflow-auto rounded-xl border border-slate-200">
            <table className="min-w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  {[
                    "Date",
                    "Admissions",
                    "Payment receipts",
                    "Cash",
                    "UPI / Bank",
                    "Late fine",
                    "Day total",
                  ].map((label, index) => (
                    <th key={label} className={`${TH} ${index === 0 ? "sticky left-0 z-30" : ""}`}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...days].reverse().slice(0, visible).map((row) => (
                  <tr
                    key={row.date}
                    role="button"
                    tabIndex={0}
                    onClick={() => drillDown(row.date)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") drillDown(row.date);
                    }}
                    className="group cursor-pointer"
                    title={`Open ${slashDate(row.date)} details`}
                  >
                    <td className={`${TD} sticky left-0 z-10 bg-white font-semibold text-indigo-700 group-hover:bg-indigo-50`}>
                      {slashDate(row.date)}
                    </td>
                    <td className={`${TD} tabular-nums`}>{formatNumber(row.admissionCount)}</td>
                    <td className={`${TD} tabular-nums`}>{formatNumber(row.paymentCount)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{formatINR(row.cashTotal)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{formatINR(row.onlineUpiTotal)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{formatINR(row.lateFine)}</td>
                    <td className={`${TD} text-right font-semibold tabular-nums text-slate-900`}>
                      {formatINR(row.totalCollected)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="sticky bottom-0 left-0 z-30 whitespace-nowrap border-t-2 border-slate-300 bg-amber-50 px-3 py-2 text-sm font-bold text-slate-800">
                    GRAND TOTAL
                  </td>
                  {[
                    report?.dayWiseGrandTotal.admissionCount ?? 0,
                    report?.dayWiseGrandTotal.paymentCount ?? 0,
                  ].map((value, index) => (
                    <td
                      key={index}
                      className="sticky bottom-0 z-20 whitespace-nowrap border-t-2 border-slate-300 bg-amber-50 px-3 py-2 text-sm font-bold tabular-nums text-slate-800"
                    >
                      {formatNumber(value)}
                    </td>
                  ))}
                  {[
                    report?.dayWiseGrandTotal.cashTotal ?? 0,
                    report?.dayWiseGrandTotal.onlineUpiTotal ?? 0,
                    report?.dayWiseGrandTotal.lateFine ?? 0,
                  ].map((value, index) => (
                    <td
                      key={index}
                      className="sticky bottom-0 z-20 whitespace-nowrap border-t-2 border-slate-300 bg-amber-50 px-3 py-2 text-right text-sm font-bold tabular-nums text-slate-800"
                    >
                      {formatINR(value)}
                    </td>
                  ))}
                  <td className="sticky bottom-0 z-20 whitespace-nowrap border-t-2 border-slate-300 bg-amber-50 px-3 py-2 text-right text-sm font-bold tabular-nums text-slate-900">
                    {formatINR(report?.dayWiseGrandTotal.totalCollected ?? 0)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <EmptyState loading={loading} text={`No activity recorded for ${activeLabel}.`} />
        )}
      </div>
    </section>
  );
}

function EmptyState({ loading, text }: { loading: boolean; text: string }) {
  if (loading) {
    return (
      <div className="space-y-2" aria-busy="true">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-10 animate-pulse rounded-lg bg-slate-100" />
        ))}
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center text-sm text-slate-500">
      {text}
    </div>
  );
}
