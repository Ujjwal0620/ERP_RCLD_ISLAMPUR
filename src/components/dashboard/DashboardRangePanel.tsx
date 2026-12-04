"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate, formatINR, formatNumber } from "@/lib/format";
import { istDateKey } from "@/lib/ist-date";

export type RangeAdmissionDetail = {
  id: string;
  stCode: string;
  name: string;
  fatherName: string;
  phone: string;
  course: string;
  admissionDate: string | null;
  totalFee: number;
  feesPaid: number;
  dueAmount: number;
  feeStatus: string;
};

export type RangePaymentDetail = {
  id: string;
  stCode: string;
  name: string;
  course: string;
  amount: number;
  paymentDate: string | null;
  mrNo: string;
  paymentMode: string;
  feeBucket: string;
  referenceNumber: string;
  note: string;
};

type ExportType = "admissions-day" | "admissions-month" | "payments-day" | "payments-month" | "all";

type Props = {
  from: string;
  to: string;
  admissions: RangeAdmissionDetail[];
  payments: RangePaymentDetail[];
};

type Group<T> = {
  key: string;
  label: string;
  rows: T[];
  count: number;
  total: number;
};

function isoDate(value: string | null): string {
  return istDateKey(value);
}

function dayLabel(value: string): string {
  if (!value) return "Unknown date";
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function monthLabel(value: string): string {
  if (!value) return "Unknown month";
  const [year, month] = value.split("-").map(Number);
  if (!year || !month) return value;
  const date = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function groupRows<T>(
  rows: T[],
  getDate: (row: T) => string | null,
  mode: "day" | "month",
  amount: (row: T) => number,
): Group<T>[] {
  const map = new Map<string, Group<T>>();
  for (const row of rows) {
    const iso = isoDate(getDate(row));
    const key = mode === "day" ? iso : iso.slice(0, 7);
    let group = map.get(key);
    if (!group) {
      group = {
        key: key || "unknown",
        label: mode === "day" ? dayLabel(key) : monthLabel(key),
        rows: [],
        count: 0,
        total: 0,
      };
      map.set(key, group);
    }
    group.rows.push(row);
    group.count += 1;
    group.total += amount(row);
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const statusClass = (status: string) =>
  /paid/i.test(status) && !/not|un|partial/i.test(status)
    ? "ok"
    : /partial/i.test(status)
      ? "warn"
      : "bad";

function AdmissionCard({
  mode,
  rows,
  canExport,
  onExport,
}: {
  mode: "day" | "month";
  rows: RangeAdmissionDetail[];
  canExport: boolean;
  onExport: () => void;
}) {
  const groups = useMemo(
    () => groupRows(rows, (row) => row.admissionDate, mode, (row) => row.totalFee),
    [rows, mode],
  );
  return (
    <article className="range-card">
      <div className="range-card-head">
        <div>
          <h3>Student admissions · {mode === "day" ? "Day wise" : "Month wise"}</h3>
          <p>
            {mode === "day"
              ? "Complete admission list grouped by each day in the selected range."
              : "Complete admission list grouped by month in the selected range."}
          </p>
        </div>
        <button type="button" className="secondary-action" disabled={!canExport} onClick={onExport}>
          Export Excel
        </button>
      </div>
      <div className="range-scroll">
        {groups.map((group) => (
          <div className="range-group" key={group.key}>
            <div className="range-group-head">
              <b>{group.label}</b>
              <span>
                {formatNumber(group.count)} admissions · {formatINR(group.total)} fee
              </span>
            </div>
            <table className="range-table">
              <thead>
                <tr>
                  <th>Registration No.</th>
                  <th>Student</th>
                  <th>Father</th>
                  <th>Phone</th>
                  <th>Course</th>
                  <th>D_O_A</th>
                  <th>Total Fee</th>
                  <th>Paid</th>
                  <th>Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {group.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="tabular-nums">
                      <span className="code-badge">{row.stCode || "—"}</span>
                    </td>
                    <td>{row.name || "—"}</td>
                    <td>{row.fatherName || "—"}</td>
                    <td className="tabular-nums">{row.phone || "—"}</td>
                    <td>{row.course || "—"}</td>
                    <td className="tabular-nums">{formatDate(row.admissionDate)}</td>
                    <td className="tabular-nums">{formatINR(row.totalFee)}</td>
                    <td className="tabular-nums">{formatINR(row.feesPaid)}</td>
                    <td className="tabular-nums">{formatINR(row.dueAmount)}</td>
                    <td>
                      <span className={`status-pill ${statusClass(row.feeStatus)}`}>{row.feeStatus}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {!groups.length && <p className="range-empty">{canExport ? "No admissions in this range." : "Select a date range to load admissions."}</p>}
      </div>
    </article>
  );
}

function PaymentCard({
  mode,
  rows,
  canExport,
  onExport,
}: {
  mode: "day" | "month";
  rows: RangePaymentDetail[];
  canExport: boolean;
  onExport: () => void;
}) {
  const groups = useMemo(
    () => groupRows(rows, (row) => row.paymentDate, mode, (row) => row.amount),
    [rows, mode],
  );
  return (
    <article className="range-card">
      <div className="range-card-head">
        <div>
          <h3>Fee payments · {mode === "day" ? "Day wise" : "Month wise"}</h3>
          <p>
            {mode === "day"
              ? "Complete payment list grouped by each payment day."
              : "Complete payment list grouped by month in the selected range."}
          </p>
        </div>
        <button type="button" className="secondary-action" disabled={!canExport} onClick={onExport}>
          Export Excel
        </button>
      </div>
      <div className="range-scroll">
        {groups.map((group) => (
          <div className="range-group" key={group.key}>
            <div className="range-group-head">
              <b>{group.label}</b>
              <span>
                {formatNumber(group.count)} receipts · {formatINR(group.total)}
              </span>
            </div>
            <table className="range-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Registration No.</th>
                  <th>Student</th>
                  <th>Course</th>
                  <th>Amount</th>
                  <th>Receipt</th>
                  <th>Mode</th>
                  <th>Reference</th>
                  <th>Bucket</th>
                </tr>
              </thead>
              <tbody>
                {group.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="tabular-nums">{formatDate(row.paymentDate)}</td>
                    <td className="tabular-nums">
                      <span className="code-badge">{row.stCode || "—"}</span>
                    </td>
                    <td>{row.name || "—"}</td>
                    <td>{row.course || "—"}</td>
                    <td className="tabular-nums">{formatINR(row.amount)}</td>
                    <td>{row.mrNo || "—"}</td>
                    <td>{row.paymentMode || "—"}</td>
                    <td>{row.referenceNumber || "—"}</td>
                    <td>{row.feeBucket || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {!groups.length && <p className="range-empty">{canExport ? "No payments in this range." : "Select a date range to load payments."}</p>}
      </div>
    </article>
  );
}

export default function DashboardRangePanel({ from, to, admissions, payments }: Props) {
  const router = useRouter();
  const [fromValue, setFromValue] = useState(from);
  const [toValue, setToValue] = useState(to);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setFromValue(from);
    setToValue(to);
  }, [from, to]);

  function apply(nextFrom: string, nextTo: string) {
    if (!nextFrom || !nextTo) return;
    const params = new URLSearchParams(window.location.search);
    params.set("from", nextFrom);
    params.set("to", nextTo);
    router.push(`/dashboard?${params.toString()}`);
  }

  async function exportRange(type: ExportType) {
    if (!from || !to) return;
    setExporting(true);
    try {
      const params = new URLSearchParams({ from, to, type });
      const response = await fetch(`/api/dashboard/range/export?${params.toString()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("EXPORT_FAILED");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rcld-dashboard-${type}-${from}-to-${to}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="erp-card dashboard-range-panel">
      <div className="dashboard-range-head">
        <div>
          <h2>Admission &amp; payment details</h2>
          <p>
            {from && to ? (
              <>
                Showing <b>{formatDate(`${from}T00:00:00.000Z`)}</b> to{" "}
                <b>{formatDate(`${to}T00:00:00.000Z`)}</b> ·{" "}
                {formatNumber(admissions.length)} admissions and{" "}
                {formatNumber(payments.length)} payments.
              </>
            ) : (
              <>
                Select a <b>From</b> and <b>To</b> date to load admission and
                payment details.
              </>
            )}
          </p>
        </div>
        <div className="dashboard-range-controls">
          <label>
            <span>From</span>
            <input
              type="date"
              value={fromValue}
              max={toValue || undefined}
              onChange={(event) => {
                const nextFrom = event.target.value;
                const nextTo = toValue && nextFrom > toValue ? nextFrom : toValue;
                setFromValue(nextFrom);
                setToValue(nextTo);
                apply(nextFrom, nextTo);
              }}
            />
          </label>
          <label>
            <span>To</span>
            <input
              type="date"
              value={toValue}
              min={fromValue || undefined}
              onChange={(event) => {
                const nextTo = event.target.value;
                const nextFrom = fromValue && nextTo < fromValue ? nextTo : fromValue;
                setFromValue(nextFrom);
                setToValue(nextTo);
                apply(nextFrom, nextTo);
              }}
            />
          </label>
          <button type="button" className="secondary-action" disabled={exporting || !from || !to} onClick={() => void exportRange("all")}>
            {exporting ? "Preparing…" : "Export all to Excel"}
          </button>
        </div>
      </div>
      <div className="dashboard-range-cards">
        <AdmissionCard mode="day" rows={admissions} canExport={Boolean(from && to)} onExport={() => void exportRange("admissions-day")} />
        <AdmissionCard mode="month" rows={admissions} canExport={Boolean(from && to)} onExport={() => void exportRange("admissions-month")} />
        <PaymentCard mode="day" rows={payments} canExport={Boolean(from && to)} onExport={() => void exportRange("payments-day")} />
        <PaymentCard mode="month" rows={payments} canExport={Boolean(from && to)} onExport={() => void exportRange("payments-month")} />
      </div>
    </section>
  );
}
