"use client";

import { useMemo } from "react";
import { CalendarClock } from "lucide-react";
import { formatINR } from "@/lib/format";
import {
  computeMonthlyKPIs,
  type FeeCalculationConfig,
  type MonthlyKPIs,
  type MonthlyStatusRow,
} from "@/lib/feeCalculations";

type Props = {
  stCode: string;
  studentName: string;
  course: string;
  initialRows: MonthlyStatusRow[];
  initialKpis?: MonthlyKPIs;
  config?: Partial<FeeCalculationConfig> | null;
  evaluationDate?: string;
  paidMonths?: string[];
  canEdit?: boolean;
};

const statusStyles: Record<MonthlyStatusRow["status"], string> = {
  PAID: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  FINE_SETTLED: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
  OVERDUE: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  DUE: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  UPCOMING: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
};

const statusLabel: Record<MonthlyStatusRow["status"], string> = {
  PAID: "Paid",
  FINE_SETTLED: "Fine Settled",
  OVERDUE: "Overdue",
  DUE: "Due",
  UPCOMING: "Due",
};

export default function StudentPaymentStatusTable({
  stCode,
  studentName,
  course,
  initialRows,
  config,
}: Props) {
  const rows = initialRows;
  const kpis = useMemo(() => computeMonthlyKPIs(rows), [rows]);
  const fineRule = config?.lateFinePerMonth ?? 50;
  const cutoffDay = config?.fineStartDay ?? 11;

  return (
    <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <CalendarClock className="h-4 w-4 text-indigo-600" />
            Late Fine Status
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {studentName || "Student"} · {stCode}
            {course ? ` · ${course}` : ""} · fine starts on the {cutoffDay}th at{" "}
            {formatINR(fineRule)}/month
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span>
            Accrued <b className="tabular-nums text-slate-900">{formatINR(kpis.totalLateFineAccrued)}</b>
          </span>
          <span>
            Due <b className="tabular-nums text-rose-600">{formatINR(kpis.totalLateFineDue)}</b>
          </span>
        </div>
      </header>

      <div className="max-h-[520px] overflow-auto">
        <table className="w-full min-w-[620px] border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
            <tr>
              <th className="border-b border-slate-200 px-3 py-2 text-left">Month</th>
              <th className="border-b border-slate-200 px-3 py-2 text-left">Status</th>
              <th className="border-b border-slate-200 px-3 py-2 text-right">Late Fine Due</th>
              <th className="border-b border-slate-200 px-3 py-2 text-right">Paid Late Fine</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.monthKey}
                className={`border-b border-slate-100 transition ${
                  row.status === "PAID"
                    ? "bg-emerald-50/40"
                    : row.status === "FINE_SETTLED"
                      ? "bg-sky-50/40"
                      : "hover:bg-slate-50"
                }`}
              >
                <td className="px-3 py-2">
                  <b className="block font-semibold tabular-nums text-slate-800">{row.shortLabel}</b>
                  <span className="text-[11px] text-slate-400">{row.monthLabel}</span>
                </td>
                <td className="px-3 py-2">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusStyles[row.status]}`}>
                    {statusLabel[row.status]}
                  </span>
                </td>
                <td className={`px-3 py-2 text-right tabular-nums ${row.lateFineDue > 0 ? "font-semibold text-rose-600" : "text-slate-400"}`}>
                  <b className="block">{formatINR(row.lateFineDue)}</b>
                  {row.lateFine > 0 && (
                    <span className="text-[11px] font-normal text-slate-400">{row.formula}</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-emerald-700">
                  {row.lateFinePaid > 0 ? formatINR(row.lateFinePaid) : "—"}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-400">
                  No late fine months yet.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="sticky bottom-0 bg-slate-50">
            <tr className="text-xs font-semibold text-slate-700">
              <th className="border-t border-slate-200 px-3 py-3 text-left" colSpan={2}>
                Totals ({kpis.overdueMonthCount} overdue)
              </th>
              <th className="border-t border-slate-200 px-3 py-3 text-right tabular-nums text-rose-600">
                {formatINR(kpis.totalLateFineDue)}
              </th>
              <th className="border-t border-slate-200 px-3 py-3 text-right tabular-nums text-emerald-700">
                {formatINR(kpis.totalLateFinePaid)}
              </th>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
