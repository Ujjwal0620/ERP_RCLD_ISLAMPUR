export const WEEK_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const SLOT_COLUMNS = ["T1", "T2", "L1/L2", "L3/L4", "ROBOTICS"] as const;
export type SlotColumn = (typeof SLOT_COLUMNS)[number];
export type TimetableCell = { day: string; hour: number; time: string; slots: Record<SlotColumn, string> };

export type SeriesSlotKind = "THEORY" | "LAB";
export type SeriesSlot = {
  day: string;
  time: string;
  hour: number;
  slot: SlotColumn;
  series: string;
  kind: SeriesSlotKind;
};
export type SeriesPair = {
  series: string;
  day: string;
  theorySlot: SeriesSlot;
  labSlot: SeriesSlot;
  /** Chronological (earlier hour first). Always exactly 2 slots. */
  slots: [SeriesSlot, SeriesSlot];
  combinedTimeRange: string;
};

const timeLabel = (hour: number) => {
  const start = 9 + hour;
  const end = start + 1;
  const fmt = (n: number) => {
    const h = n % 12 || 12;
    return `${h}${n < 12 ? " AM" : " PM"}`;
  };
  // Keep the legacy label shape used by existing saved schedules/selection keys.
  return `${fmt(start)} – ${fmt(end)}`;
};

export function slotKindOf(slot: SlotColumn): SeriesSlotKind {
  // ROBOTICS is a same-room 2-hour block (first hour theory, second lab) handled
  // specially by pair-building logic. Default to THEORY for compatibility.
  if (slot === "ROBOTICS") return "THEORY";
  return slot === "T1" || slot === "T2" ? "THEORY" : "LAB";
}

function parseClockMinutes(value: string): number | null {
  const text = String(value || "").trim().toLowerCase();
  const match = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/.exec(text);
  if (!match) return null;
  let hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2] || "0", 10);
  const meridiem = match[3];
  if (!Number.isFinite(hours) || hours > 23 || minutes > 59) return null;
  if (meridiem === "pm" && hours < 12) hours += 12;
  if (meridiem === "am" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function formatMinutes(totalMinutes: number): string {
  const normalized = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  const meridiem = hours < 12 ? "AM" : "PM";
  const displayHour = hours % 12 || 12;
  return `${displayHour}:${String(minutes).padStart(2, "0")} ${meridiem}`;
}

function combinedRangeFromSlots(a: SeriesSlot, b: SeriesSlot): string {
  const slots = [a, b].slice().sort((x, y) => x.hour - y.hour);
  const starts = slots.map((s) => parseClockMinutes(s.time));
  const start = starts[0];
  // Each slot is 1 hour; end is start of last + 60 minutes.
  const lastStart = starts[starts.length - 1];
  if (start === null || lastStart === null) return `${slots[0].time} – ${slots[1].time}`;
  return `${formatMinutes(start)} – ${formatMinutes(lastStart + 60)}`;
}

export function generateWeeklyGrid(): TimetableCell[] {
  const rows: TimetableCell[] = [];
  for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
    for (let hour = 0; hour < 10; hour++) {
      const swap = hour % 2 === 1;
      let values: [string, string, string, string];

      if (dayIndex === 6) {
        // Sunday: C1-C20 across 10 hours (9AM-7PM), swapped on the second hour of each 2-hour block.
        // Each 2-hour block carries 4 series (2 T1/T2 + 2 L1/L2/L3/L4) = 20 series total = 40 cells.
        const p = Math.floor(hour / 2) * 4 + 1;
        const a: [string, string] = [`C${p}`, `C${p + 1}`];
        const b: [string, string] = [`C${p + 2}`, `C${p + 3}`];
        values = swap ? [...b, ...a] : [...a, ...b];
      } else if (hour >= 8) {
        // Monday-Saturday 5:00 PM-7:00 PM (S1-S24), swapped on the second hour of each 2-hour pair.
        const s = 1 + dayIndex * 4;
        values = swap
          ? [`S${s + 1}`, `S${s + 3}`, `S${s}`, `S${s + 2}`]
          : [`S${s}`, `S${s + 2}`, `S${s + 1}`, `S${s + 3}`];
      } else {
        // Monday-Saturday 9:00 AM-5:00 PM (A/B series), swapped on the second hour of each pair.
        const base = 1 + dayIndex * 8;
        const pair = Math.floor(hour / 2) * 2 + 1;
        const first = base + pair - 1;
        const second = base + pair;
        const theory = swap ? second : first;
        const lab = swap ? first : second;
        values = [`A${theory}`, `B${theory}`, `A${lab}`, `B${lab}`];
      }

      // Robotics: 5 consecutive 2-hour blocks per day, same ROBOTICS room for both hours.
      // R1-R5 Mon, R6-R10 Tue, ..., R31-R35 Sun.
      const roboticsBlock = Math.floor(hour / 2); // 0..4
      const roboticsSeries = `R${1 + dayIndex * 5 + roboticsBlock}`;

      rows.push({
        day: WEEK_DAYS[dayIndex],
        hour,
        time: timeLabel(hour),
        slots: { T1: values[0], T2: values[1], "L1/L2": values[2], "L3/L4": values[3], ROBOTICS: roboticsSeries },
      });
    }
  }
  return rows;
}

export function allSeriesCodes(): string[] {
  const codes = new Set<string>();
  for (const row of generateWeeklyGrid()) {
    for (const col of SLOT_COLUMNS) codes.add(row.slots[col]);
  }
  return Array.from(codes);
}

let _seriesPairIndex: Map<string, SeriesPair> | null = null;

function buildSeriesPairIndex(): Map<string, SeriesPair> {
  const bySeries = new Map<string, SeriesSlot[]>();
  for (const row of generateWeeklyGrid()) {
    for (const col of SLOT_COLUMNS) {
      const series = String(row.slots[col] || "").trim().toUpperCase();
      if (!series) continue;
      let kind = slotKindOf(col);
      // Robotics uses same room column for both hours; kind is resolved after grouping.
      if (col === "ROBOTICS") kind = "THEORY";
      const entry: SeriesSlot = { day: row.day, time: row.time, hour: row.hour, slot: col, series, kind };
      const list = bySeries.get(series) || [];
      list.push(entry);
      bySeries.set(series, list);
    }
  }

  const index = new Map<string, SeriesPair>();
  for (const [series, slots] of bySeries.entries()) {
    let theory = slots.find((s) => s.kind === "THEORY");
    let lab = slots.find((s) => s.kind === "LAB");

    // Robotics same-room pair: two ROBOTICS slots, consecutive hours.
    if ((!theory || !lab) && slots.length === 2 && slots.every((s) => s.slot === "ROBOTICS")) {
      const orderedSlots = slots.slice().sort((a, b) => a.hour - b.hour);
      theory = { ...orderedSlots[0], kind: "THEORY" };
      lab = { ...orderedSlots[1], kind: "LAB" };
    }

    if (!theory || !lab) continue;
    // Defensive: a valid RCLD series is exactly 1 theory + 1 lab.
    if (slots.length !== 2) continue;
    const ordered = [theory, lab].slice().sort((a, b) => a.hour - b.hour) as [SeriesSlot, SeriesSlot];
    index.set(series, {
      series,
      day: theory.day,
      theorySlot: theory,
      labSlot: lab,
      slots: ordered,
      combinedTimeRange: combinedRangeFromSlots(theory, lab),
    });
  }
  return index;
}

export function getSeriesPairIndex(): Map<string, SeriesPair> {
  if (!_seriesPairIndex) _seriesPairIndex = buildSeriesPairIndex();
  return _seriesPairIndex;
}

/** Returns the indivisible Theory+Lab pair for a series code (e.g. A1/B1/S1/C1). */
export function getSeriesPair(seriesCode: string): SeriesPair | null {
  const key = String(seriesCode || "").trim().toUpperCase();
  if (!key) return null;
  return getSeriesPairIndex().get(key) || null;
}

export function listSeriesPairs(): SeriesPair[] {
  return Array.from(getSeriesPairIndex().values());
}

/** Human label: `A1 — Mon · Theory 9:00 AM – 10:00 AM (T1) + Lab 10:00 AM – 11:00 AM (L1/L2)` */
export function formatSeriesPairLabel(seriesCode: string): string {
  const pair = getSeriesPair(seriesCode);
  if (!pair) return String(seriesCode || "").trim().toUpperCase();
  const dayShort = pair.day.slice(0, 3);
  if (pair.series.startsWith("R")) {
    return `${pair.series} — ${dayShort} · 2 Hrs Theory + Lab in Robotics Room (${pair.combinedTimeRange})`;
  }
  if (pair.series.startsWith("S")) {
    return `${pair.series} — ${dayShort} · Theory ${pair.theorySlot.time} (${pair.theorySlot.slot}) + Lab ${pair.labSlot.time} (${pair.labSlot.slot}) · Concurrent batches allowed`;
  }
  return `${pair.series} — ${dayShort} · Theory ${pair.theorySlot.time} (${pair.theorySlot.slot}) + Lab ${pair.labSlot.time} (${pair.labSlot.slot})`;
}

/** Expand series codes into concrete schedule slots (2 slots per series). Deduped. */
export function expandSeriesToScheduleSlots(seriesCodes: string[]): SeriesSlot[] {
  const out: SeriesSlot[] = [];
  const seen = new Set<string>();
  for (const raw of seriesCodes) {
    const pair = getSeriesPair(raw);
    if (!pair) continue;
    for (const slot of pair.slots) {
      const k = `${slot.day}__${slot.time}__${slot.slot}__${slot.series}`.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(slot);
    }
  }
  return out;
}
