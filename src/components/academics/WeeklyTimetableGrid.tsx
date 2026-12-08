"use client";

import { useMemo } from "react";
import { generateWeeklyGrid, SLOT_COLUMNS, WEEK_DAYS, type SlotColumn } from "@/lib/timetable";

export type OccupiedMap = Record<string, { batchCode: string; batchName: string; status?: string }>;

export type TimetableSelection = { day: string; time: string; hour: number; workArea: SlotColumn; series: string };

function keyOf(day: string, time: string, workArea: string) {
  return `${day}__${time}__${workArea}`.toLowerCase();
}

export function selectionKey(sel: { day: string; time: string; workArea: string }) {
  return keyOf(sel.day, sel.time, sel.workArea);
}

export default function WeeklyTimetableGrid({
  occupied = {},
  selectedKeys = [],
  onToggle,
  readOnly = false,
  title = "WEEKLY BATCH TIMETABLE",
  subtitle = "RCLD / ISLAMPUR CENTER  |  1HR CLASSES  |  THEORY + LAB WORK AREA",
}: {
  occupied?: OccupiedMap;
  selectedKeys?: string[];
  onToggle?: (sel: TimetableSelection) => void;
  readOnly?: boolean;
  title?: string;
  subtitle?: string;
}) {
  const grid = useMemo(() => generateWeeklyGrid(), []);
  const grouped = useMemo(() => {
    const map = new Map<string, typeof grid>();
    for (const row of grid) {
      const arr = map.get(row.day) || [];
      arr.push(row);
      map.set(row.day, arr);
    }
    return WEEK_DAYS.map((day) => ({ day, rows: map.get(day) || [] }));
  }, [grid]);

  const selected = new Set(selectedKeys);

  return (
    <div className="rcld-tt-wrap">
      <div className="rcld-tt-head">
        <div className="rcld-tt-head-left">
          <div className="rcld-tt-title">{title}</div>
          <div className="rcld-tt-sub">{subtitle}</div>
        </div>
        <div className="rcld-tt-legend">
          <span className="rcld-tt-leg"><i className="rcld-tt-swatch avail" /> Available</span>
          <span className="rcld-tt-leg"><i className="rcld-tt-swatch sel" /> Selected</span>
          <span className="rcld-tt-leg"><i className="rcld-tt-swatch occ" /> Occupied</span>
        </div>
      </div>

      <div className="rcld-tt-scroll">
        <table className="rcld-tt-table">
          <thead>
            <tr>
              <th className="rcld-tt-day-col">DAY</th>
              <th className="rcld-tt-time-col">TIME</th>
              {SLOT_COLUMNS.map((col) => (
                <th key={col} className={`rcld-tt-wa ${col === "T1" || col === "T2" ? "theory" : "lab"}`}>
                  <div className="rcld-tt-wa-main">{col}</div>
                  <div className="rcld-tt-wa-sub">{col === "T1" || col === "T2" ? "THEORY" : "LAB / PRACTICAL"}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grouped.flatMap(({ day, rows }) => rows.map((row, idx) => {
              const isLastOfDay = idx === rows.length - 1;
              const isFirstOfDay = idx === 0;
              return (
                <tr key={`${day}-${row.hour}`} className={isLastOfDay ? "rcld-tt-day-end" : ""}>
                  {isFirstOfDay ? (
                    <td className="rcld-tt-day" rowSpan={rows.length}>
                      <span className="rcld-tt-day-text">{day.toUpperCase()}</span>
                    </td>
                  ) : null}
                  <td className="rcld-tt-time">{row.time}</td>
                  {SLOT_COLUMNS.map((col) => {
                    const series = row.slots[col];
                    const k = keyOf(day, row.time, col);
                    const occ = occupied[k];
                    const isSelected = selected.has(k);
                    const cls = [
                      "rcld-tt-cell",
                      col === "T1" || col === "T2" ? "theory" : "lab",
                      occ ? "occupied" : "available",
                      isSelected ? "selected" : "",
                      readOnly || occ ? "readonly" : "clickable",
                    ].filter(Boolean).join(" ");
                    const label = occ ? `${series} • ${occ.batchCode || occ.batchName || "Occupied"}` : series;
                    return (
                      <td key={col} className={cls}>
                        <button
                          type="button"
                          className="rcld-tt-cell-btn"
                          disabled={readOnly || !!occ}
                          title={occ ? `Occupied by ${occ.batchCode}${occ.batchName ? ` (${occ.batchName})` : ""}` : `Select ${series} (${day} ${row.time} ${col})`}
                          onClick={() => onToggle?.({ day, time: row.time, hour: row.hour, workArea: col, series })}
                        >
                          <span className="rcld-tt-series">{series}</span>
                          {occ ? <span className="rcld-tt-occ">{occ.batchCode || "Occupied"}</span> : <span className="rcld-tt-free">Available</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            }))}
          </tbody>
        </table>
      </div>
      {!readOnly && <p className="rcld-tt-hint">Click available cells to select slots. Occupied cells are locked and cannot be double-booked.</p>}
    </div>
  );
}
