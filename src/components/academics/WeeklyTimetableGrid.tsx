"use client";

import { useMemo, useState } from "react";
import {
  generateWeeklyGrid,
  getSeriesPair,
  SLOT_COLUMNS,
  WEEK_DAYS,
  type SlotColumn,
} from "@/lib/timetable";

export type OccupiedEntry = { batchCode: string; batchName: string; status?: string; count?: number; batches?: Array<{ batchCode: string; batchName: string; teacher?: string }> };
export type OccupiedMap = Record<string, OccupiedEntry>;

export type TimetableSelection = { day: string; time: string; hour: number; workArea: SlotColumn; series: string };

function keyOf(day: string, time: string, workArea: string) {
  return `${day}__${time}__${workArea}`.toLowerCase();
}

export function selectionKey(sel: { day: string; time: string; workArea: string }) {
  return keyOf(sel.day, sel.time, sel.workArea);
}

/**
 * Series-pair aware weekly timetable.
 *
 * - `selectedSeries` is the source of truth (one entry = one complete Theory+Lab pair).
 * - Clicking any Theory OR Lab cell toggles the whole series pair.
 * - Hovering any cell previews both cells of that pair.
 * - A pair is OCCUPIED (and fully locked) if either of its cells is occupied.
 */
export default function WeeklyTimetableGrid({
  occupied = {},
  selectedKeys = [],
  selectedSeries = [],
  onToggle,
  onToggleSeries,
  readOnly = false,
  title = "WEEKLY BATCH TIMETABLE",
  subtitle = "RCLD / ISLAMPUR CENTER  |  1HR CLASSES  |  THEORY + LAB WORK AREA",
}: {
  occupied?: OccupiedMap;
  /** Legacy cell keys (still supported). Prefer selectedSeries. */
  selectedKeys?: string[];
  /** Selected series codes (source of truth). Each code selects its full Theory+Lab pair. */
  selectedSeries?: string[];
  /** Legacy per-cell toggle. */
  onToggle?: (sel: TimetableSelection) => void;
  /** Preferred: toggle a whole series pair by series code. */
  onToggleSeries?: (series: string) => void;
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

  const [hoverSeries, setHoverSeries] = useState<string | null>(null);

  const selectedCellKeys = useMemo(() => {
    const set = new Set<string>(selectedKeys);
    for (const code of selectedSeries) {
      const pair = getSeriesPair(code);
      if (!pair) continue;
      for (const slot of pair.slots) set.add(keyOf(slot.day, slot.time, slot.slot));
    }
    return set;
  }, [selectedKeys, selectedSeries]);

  const selectedSeriesSet = useMemo(
    () => new Set(selectedSeries.map((s) => String(s || "").trim().toUpperCase()).filter(Boolean)),
    [selectedSeries]
  );

  function handleClick(sel: TimetableSelection) {
    if (onToggleSeries) {
      onToggleSeries(sel.series);
      return;
    }
    onToggle?.(sel);
  }

  return (
    <div className="rcld-tt-wrap">
      <div className="rcld-tt-head">
        <div className="rcld-tt-head-left">
          <div className="rcld-tt-title">{title}</div>
          <div className="rcld-tt-sub">{subtitle}</div>
        </div>
        <div className="rcld-tt-legend">
          <span className="rcld-tt-leg"><i className="rcld-tt-swatch avail" /> Available</span>
          <span className="rcld-tt-leg"><i className="rcld-tt-swatch sel" /> Selected (Theory + Lab pair)</span>
          <span className="rcld-tt-leg"><i className="rcld-tt-swatch occ" /> Occupied</span>
          <span className="rcld-tt-leg"><i className="rcld-tt-swatch robotics" /> Robotics (2H same room)</span>
          <span className="rcld-tt-leg"><i className="rcld-tt-swatch school" /> School (concurrent)</span>
        </div>
      </div>

      <div className="rcld-tt-scroll">
        <table className="rcld-tt-table">
          <thead>
            <tr>
              <th className="rcld-tt-day-col">DAY</th>
              <th className="rcld-tt-time-col">TIME</th>
              {SLOT_COLUMNS.map((col) => (
                <th key={col} className={`rcld-tt-wa ${col === "T1" || col === "T2" ? "theory" : col === "ROBOTICS" ? "robotics" : "lab"}`} title={col === "ROBOTICS" ? "Robotics Room — 2 Hrs Theory & Lab in Same Room" : undefined}>
                  <div className="rcld-tt-wa-main">{col === "ROBOTICS" ? "ROB" : col}</div>
                  <div className="rcld-tt-wa-sub">{col === "ROBOTICS" ? "ROBOTICS · 2H" : col === "T1" || col === "T2" ? "THEORY" : "LAB / PRACTICAL"}</div>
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
                    const selfOcc = occupied[k];
                    const pair = getSeriesPair(series);
                    const pairOcc = pair
                      ? (occupied[keyOf(pair.theorySlot.day, pair.theorySlot.time, pair.theorySlot.slot)]
                        || occupied[keyOf(pair.labSlot.day, pair.labSlot.time, pair.labSlot.slot)])
                      : undefined;
                    const isSchoolSlot = /^S\d+/i.test(String(series || ""));
                    // School S-series permits concurrent batches; show a teal count badge and never lock.
                    const occ = isSchoolSlot ? undefined : (selfOcc || pairOcc);
                    const schoolInfo = isSchoolSlot ? (selfOcc || pairOcc) : undefined;
                    const isSelected = selectedCellKeys.has(k) || selectedSeriesSet.has(String(series).toUpperCase());
                    const isHoverPair = !readOnly && !occ && hoverSeries === String(series).toUpperCase();
                    const kind = col === "ROBOTICS" ? "robotics" : col === "T1" || col === "T2" ? "theory" : "lab";
                    const cls = [
                      "rcld-tt-cell",
                      kind,
                      isSchoolSlot ? "school-shared" : occ ? "occupied" : "available",
                      isSelected ? "selected" : "",
                      isHoverPair ? "pair-hover" : "",
                      readOnly || occ ? "readonly" : "clickable",
                    ].filter(Boolean).join(" ");

                    const pairedOther = pair
                      ? (kind === "theory" ? pair.labSlot : pair.theorySlot)
                      : null;
                    const title = isSchoolSlot
                      ? `${series} — ${schoolInfo?.count || 0} School batch(es)${schoolInfo?.batches?.length ? `: ${schoolInfo.batches.map((b) => `${b.batchCode}${b.teacher ? ` (${b.teacher})` : ""}`).join(", ")}` : ""} — click to add another concurrent batch`
                      : occ
                        ? `Occupied by ${occ.batchCode}${occ.batchName ? ` (${occ.batchName})` : ""}${pairOcc && !selfOcc ? " (paired slot locked)" : ""}`
                        : pair
                          ? `${series} ${kind === "robotics" ? "2h same-room Theory+Lab" : kind === "theory" ? "Theory" : "Lab"} (${day} ${row.time} ${col}) — click to select full pair: ${pair.theorySlot.time} (${pair.theorySlot.slot}) + ${pair.labSlot.time} (${pair.labSlot.slot})`
                          : `Select ${series} (${day} ${row.time} ${col})`;

                    return (
                      <td key={col} className={cls}>
                        <button
                          type="button"
                          className="rcld-tt-cell-btn"
                          disabled={readOnly || !!occ}
                          title={title}
                          onMouseEnter={() => { if (!readOnly && !occ) setHoverSeries(String(series).toUpperCase()); }}
                          onMouseLeave={() => setHoverSeries((cur) => (cur === String(series).toUpperCase() ? null : cur))}
                          onFocus={() => { if (!readOnly && !occ) setHoverSeries(String(series).toUpperCase()); }}
                          onBlur={() => setHoverSeries((cur) => (cur === String(series).toUpperCase() ? null : cur))}
                          onClick={() => handleClick({ day, time: row.time, hour: row.hour, workArea: col, series })}
                        >
                          <span className="rcld-tt-series">{series}</span>
                          {isSchoolSlot ? (
                            <span className="rcld-tt-school-count" title={title}>{series} · {schoolInfo?.count || 0} Batch{schoolInfo?.count === 1 ? "" : "es"}</span>
                          ) : occ ? (
                            <span className="rcld-tt-occ">{occ.batchCode || "Occupied"}</span>
                          ) : isSelected ? (
                            <span className={`rcld-tt-picked ${kind}`}>{kind === "robotics" ? "✓ Robotics (2h Theory+Lab)" : kind === "theory" ? "✓ Theory" : "✓ Lab (Auto)"}</span>
                          ) : isHoverPair ? (
                            <span className="rcld-tt-pairhint">{kind === "robotics" ? "2h Same Room" : kind === "theory" ? "Theory + Lab" : "Lab + Theory"}</span>
                          ) : (
                            <span className="rcld-tt-free">Available</span>
                          )}
                          {!occ && !isSchoolSlot && pairedOther && (isSelected || isHoverPair) ? (
                            <span className="rcld-tt-paired-with">
                              {kind === "robotics" ? "2h Theory + Lab" : kind === "theory" ? `Lab ${pairedOther.time}` : `Theory ${pairedOther.time}`}
                            </span>
                          ) : null}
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
      {!readOnly && <p className="rcld-tt-hint">Click any Theory, Lab or Robotics cell to select its full series pair. A/B/C/R and Robotics cells are exclusive; School S cells allow concurrent batches with different teachers.</p>}
    </div>
  );
}
