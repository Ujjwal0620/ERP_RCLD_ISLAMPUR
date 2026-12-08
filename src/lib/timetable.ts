export const WEEK_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const SLOT_COLUMNS = ["T1", "T2", "L1/L2", "L3/L4"] as const;
export type SlotColumn = (typeof SLOT_COLUMNS)[number];
export type TimetableCell = { day: string; hour: number; time: string; slots: Record<SlotColumn, string> };

const timeLabel = (hour: number) => {
  const start = 9 + hour;
  const end = start + 1;
  const fmt = (n: number) => {
    const h = n % 12 || 12;
    return `${h}${n < 12 ? " AM" : " PM"}`;
  };
  return `${fmt(start)} – ${fmt(end)}`;
};

export function generateWeeklyGrid(): TimetableCell[] {
  const rows: TimetableCell[] = [];
  for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
    for (let hour = 0; hour < 10; hour++) {
      const swap = hour % 2 === 1;
      let values: [string, string, string, string];

      if (dayIndex === 6) {
        // Sunday: C1-C40 across 10 hours (9AM-7PM), swapped on second hour of each pair.
        const p = Math.floor(hour / 2) * 4 + 1;
        const a: [string, string] = [`C${p}`, `C${p + 1}`];
        const b: [string, string] = [`C${p + 2}`, `C${p + 3}`];
        values = swap ? [...b, ...a] : [...a, ...b];
      } else if (hour >= 8) {
        // Monday-Saturday 5:00 PM-7:00 PM (S1-S24), swap on second hour of each 2-hour pair.
        const s = 1 + dayIndex * 4;
        values = swap
          ? [`S${s + 1}`, `S${s + 3}`, `S${s}`, `S${s + 2}`]
          : [`S${s}`, `S${s + 2}`, `S${s + 1}`, `S${s + 3}`];
      } else {
        // Monday-Saturday 9:00 AM-5:00 PM (A/B series), swap on second hour of each pair.
        const base = 1 + dayIndex * 8;
        const pair = Math.floor(hour / 2) * 2 + 1;
        const first = base + pair - 1;
        const second = base + pair;
        const theory = swap ? second : first;
        const lab = swap ? first : second;
        values = [`A${theory}`, `B${theory}`, `A${lab}`, `B${lab}`];
      }

      rows.push({
        day: WEEK_DAYS[dayIndex],
        hour,
        time: timeLabel(hour),
        slots: { T1: values[0], T2: values[1], "L1/L2": values[2], "L3/L4": values[3] },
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
