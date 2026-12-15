/**
 * Pure batch presentation helpers (safe for client components).
 *
 * These format the batch picker label used by the Student Registry, Shift
 * Batch and Drop Back screens. No database access happens here.
 */

import { getSeriesPair } from "@/lib/timetable";

export type BatchScheduleSlotLike = {
  day?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  room?: unknown;
  note?: unknown;
  series?: unknown;
  workArea?: unknown;
  facultyId?: unknown;
  facultyName?: unknown;
};

export type BatchOptionLike = {
  id?: unknown;
  _id?: unknown;
  code?: unknown;
  batchCode?: unknown;
  name?: unknown;
  courseCode?: unknown;
  courseName?: unknown;
  capacity?: unknown;
  status?: unknown;
  facultyName?: unknown;
  facultyNames?: unknown;
  staffAssignments?: unknown;
  schedule?: unknown;
  schedules?: unknown;
  series?: unknown;
  assignedCount?: unknown;
  remaining?: unknown;
  available?: unknown;
};

const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAY_SHORT: Record<string, string> = {
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
  sunday: "Sun",
};

export function batchOptionCode(batch: BatchOptionLike): string {
  return String(batch.batchCode || batch.code || "").trim().toUpperCase();
}

export function batchOptionName(batch: BatchOptionLike): string {
  return String(batch.name || "").trim();
}

export function batchOptionSchedule(batch: BatchOptionLike): BatchScheduleSlotLike[] {
  const source = Array.isArray(batch.schedules)
    ? batch.schedules
    : Array.isArray(batch.schedule)
      ? batch.schedule
      : [];
  return source as BatchScheduleSlotLike[];
}

/** Unique series codes (A12/A28…) for display, never for membership matching. */
export function batchOptionSeries(batch: BatchOptionLike): string[] {
  const direct = Array.isArray(batch.series)
    ? batch.series
    : typeof batch.series === "string"
      ? batch.series.split(",")
      : [];
  const fromSchedule = batchOptionSchedule(batch).map((slot) => slot.series);
  return [...new Set([...direct, ...fromSchedule].map((value) => String(value ?? "").trim().toUpperCase()).filter(Boolean))];
}

/** Prefer the short course code (as shown in the spec example); fall back to the name. */
export function batchOptionCourseDisplay(batch: BatchOptionLike): string {
  const code = String(batch.courseCode || "").trim().toUpperCase();
  const name = String(batch.courseName || "").trim();
  if (code) return code;
  if (name) return name;
  return "No course";
}

/** Dedupe active faculty names from every shape the data may use. */
export function batchOptionFacultyDisplay(batch: BatchOptionLike): string {
  const names: string[] = [];
  const push = (value: unknown) => {
    const text = String(value ?? "").trim();
    if (text) names.push(text);
  };

  push(batch.facultyName);
  if (Array.isArray(batch.facultyNames)) batch.facultyNames.forEach(push);
  if (Array.isArray(batch.staffAssignments)) {
    for (const assignment of batch.staffAssignments) {
      if (!assignment || typeof assignment !== "object") continue;
      const record = assignment as Record<string, unknown>;
      push(record.name || record.fullName || record.facultyName);
    }
  }
  for (const slot of batchOptionSchedule(batch)) push(slot.facultyName);

  return [...new Set(names)].join(", ") || "Unassigned";
}

function parseClockTokens(value: unknown): number[] {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return [];
  const results: number[] = [];
  const regex = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text))) {
    let hours = Number.parseInt(match[1], 10);
    const minutes = Number.parseInt(match[2] || "0", 10);
    const meridiem = match[3];
    if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes > 59) continue;
    if (meridiem === "pm" && hours < 12) hours += 12;
    if (meridiem === "am" && hours === 12) hours = 0;
    if (hours > 23) continue;
    results.push(hours * 60 + minutes);
  }
  return results;
}

function formatClock(totalMinutes: number): string {
  const normalized = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  const meridiem = hours < 12 ? "AM" : "PM";
  const displayHour = hours % 12 || 12;
  return `${displayHour}:${String(minutes).padStart(2, "0")} ${meridiem}`;
}

function slotRange(slot: BatchScheduleSlotLike): { start: number; end: number } | null {
  const startTokens = parseClockTokens(slot.startTime);
  if (!startTokens.length) return null;
  const start = startTokens[0];
  const endTokens = parseClockTokens(slot.endTime);
  const end = startTokens.length > 1 ? startTokens[1] : endTokens[0];
  if (end === undefined || !Number.isFinite(end) || end <= start) {
    return { start, end: start + 60 };
  }
  return { start, end };
}

function mergeRanges(ranges: Array<{ start: number; end: number }>): Array<{ start: number; end: number }> {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

/**
 * Human-readable timetable summary, merging consecutive hours.
 * `Tue 11:00 AM–1:00 PM`, `Mon & Thu 9:00 AM–11:00 AM`.
 */
export function batchOptionTimingSummary(batch: BatchOptionLike): string {
  const byDay = new Map<string, Array<{ start: number; end: number }>>();
  const byDaySlots = new Map<string, BatchScheduleSlotLike[]>();
  for (const slot of batchOptionSchedule(batch)) {
    const day = String(slot.day ?? "").trim();
    if (!day) continue;
    const range = slotRange(slot);
    if (!range) continue;
    const key = DAY_ORDER.find((candidate) => candidate.toLowerCase() === day.toLowerCase()) || day;
    const list = byDay.get(key) ?? [];
    list.push(range);
    byDay.set(key, list);
    const slotList = byDaySlots.get(key) ?? [];
    slotList.push(slot);
    byDaySlots.set(key, slotList);
  }
  if (!byDay.size) return "Timing not set";

  const orderedDays = [...byDay.keys()].sort((a, b) => {
    const ai = DAY_ORDER.indexOf(a);
    const bi = DAY_ORDER.indexOf(b);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  // Build per-day range text including work-area hint when useful (T1/L1/L2).
  const dayLabels: Array<{ day: string; text: string }> = [];
  for (const day of orderedDays) {
    const merged = mergeRanges(byDay.get(day) ?? []);
    if (!merged.length) continue;
    const rangesText = merged.map((range) => `${formatClock(range.start)}–${formatClock(range.end)}`).join(", ");
    // Collect work areas for this day for a compact suffix like (T1+L1/L2)
    const areas = [...new Set((byDaySlots.get(day) ?? []).map((s) => String(s.workArea ?? "").trim().toUpperCase()).filter(Boolean))];
    const areaSuffix = areas.length ? ` (${areas.join("+")})` : "";
    const label = DAY_SHORT[day.toLowerCase()] || day.slice(0, 3);
    dayLabels.push({ day: label, text: `${rangesText}${areaSuffix}` });
  }
  if (!dayLabels.length) return "Timing not set";

  // Group same text across days.
  const grouped = new Map<string, string[]>();
  for (const item of dayLabels) {
    const days = grouped.get(item.text) ?? [];
    days.push(item.day);
    grouped.set(item.text, days);
  }
  return [...grouped.entries()]
    .map(([rangesText, days]) => `${days.length === 2 ? days.join(" & ") : days.join(", ")} ${rangesText}`)
    .join(", ");
}

export function batchOptionSeatsLabel(batch: BatchOptionLike): string {
  const capacity = Number(batch.capacity ?? 0);
  const assigned = Number(batch.assignedCount ?? 0);
  const remaining = batch.remaining === null || batch.remaining === undefined
    ? (capacity > 0 ? Math.max(0, capacity - assigned) : null)
    : Number(batch.remaining);
  if (capacity <= 0 && (remaining === null || Number.isNaN(remaining))) return "No seat limit";
  return `${remaining ?? 0} seats left`;
}

/**
 * `RCLD-BATCH-001 (A12) · DOM · Tue 11:00 AM–1:00 PM · Faculty: Rahul Sharma · 30 seats left`
 */
export function formatBatchOptionLabel(batch: BatchOptionLike, options?: { otherCourse?: boolean }): string {
  const code = batchOptionCode(batch) || "Batch";
  const series = batchOptionSeries(batch);
  const codePart = series.length ? `${code} (${series.join(", ")})` : code;
  const parts = [
    codePart,
    batchOptionCourseDisplay(batch),
    batchOptionTimingSummary(batch),
    `Faculty: ${batchOptionFacultyDisplay(batch)}`,
    batchOptionSeatsLabel(batch),
  ].filter(Boolean);
  const label = parts.join(" · ");
  return options?.otherCourse ? `${label} · Other course` : label;
}
