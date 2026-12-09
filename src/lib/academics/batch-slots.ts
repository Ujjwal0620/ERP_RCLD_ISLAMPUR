import mongoose from "mongoose";
import Batch from "@/models/Batch";
import { batchCodesOf, batchNamesOf } from "@/lib/academics/student-batches";

/**
 * Timetable/slot helpers.
 *
 * The weekly grid stores `startTime` as a display label (e.g. "9 AM – 10 AM")
 * while manual slots may store "09:00". Comparing raw strings let the same
 * real hour be booked twice, so slot conflicts now compare the parsed start
 * minute as well as the work area.
 */

export type SlotLike = {
  day?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  workArea?: unknown;
  series?: unknown;
  room?: unknown;
  note?: unknown;
};

export type SlotConflict = {
  day: string;
  time: string;
  startTime: string;
  workArea: string;
  series: string;
  batchCode: string;
  batchName: string;
};

const compact = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** Parse the first clock time in a label into minutes from midnight. */
export function slotStartMinutes(value: unknown): number | null {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return null;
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

/** Key used by the timetable grid UI for occupied/selected cells. */
export function timetableCellKey(day: unknown, time: unknown, workArea: unknown): string {
  return `${String(day ?? "")}__${String(time ?? "")}__${String(workArea ?? "")}`.toLowerCase();
}

/** Normalised key used to detect real double-booking. */
export function slotConflictKey(day: unknown, startTime: unknown, workArea: unknown): string {
  const start = slotStartMinutes(startTime);
  return `${compact(day)}__${start === null ? compact(startTime) : start}__${compact(workArea)}`;
}

/**
 * Only batches that can actually hold a live timetable occupy a slot.
 * Completed/cancelled batches must not lock a timetable cell forever. A legacy
 * document with no `status` is treated as live, matching `batchIsLive`.
 */
export const LIVE_BATCH_FILTER = { active: { $ne: false }, status: { $nin: ["COMPLETED", "CANCELLED"] } };

export function batchIsLive(status: unknown, active: unknown): boolean {
  const value = String(status ?? "").trim().toUpperCase();
  return active !== false && (value === "PLANNED" || value === "ACTIVE" || value === "");
}

export type BatchScheduleConflicts = {
  slotConflicts: SlotConflict[];
  facultyConflicts: SlotConflict[];
};

/**
 * Detects occupied slot cells and faculty double-booking across live batches.
 * Only reads data.
 */
export async function findBatchScheduleConflicts(input: {
  schedule: SlotLike[];
  excludeId?: string | null;
  facultyId?: string | null;
}): Promise<BatchScheduleConflicts> {
  const wantedSlots = new Map<string, { day: string; startTime: string; workArea: string }>();
  for (const slot of input.schedule) {
    const day = String(slot.day ?? "").trim();
    const startTime = String(slot.startTime ?? "").trim();
    const workArea = String(slot.workArea ?? "").trim();
    if (!day || !startTime || !workArea) continue;
    wantedSlots.set(slotConflictKey(day, startTime, workArea), { day, startTime, workArea });
  }

  const facultyId = String(input.facultyId ?? "").trim();
  if (!wantedSlots.size && !facultyId) return { slotConflicts: [], facultyConflicts: [] };

  const filter: Record<string, unknown> = { ...LIVE_BATCH_FILTER };
  if (input.excludeId && mongoose.isValidObjectId(input.excludeId)) filter._id = { $ne: input.excludeId };

  const batches = await Batch.find(filter)
    .select("code batchCode name facultyId facultyName status active schedule")
    .lean();

  const facultyWanted = new Map<string, { day: string; startTime: string; workArea: string }>();
  if (facultyId) {
    for (const slot of input.schedule) {
      const day = String(slot.day ?? "").trim();
      const startTime = String(slot.startTime ?? "").trim();
      if (!day || !startTime) continue;
      const minutes = slotStartMinutes(startTime);
      facultyWanted.set(`${compact(day)}__${minutes === null ? compact(startTime) : minutes}`, {
        day,
        startTime,
        workArea: String(slot.workArea ?? "").trim(),
      });
    }
  }

  const slotConflicts: SlotConflict[] = [];
  const facultyConflicts: SlotConflict[] = [];
  const seenSlot = new Set<string>();
  const seenFaculty = new Set<string>();

  for (const batch of batches) {
    const codes = batchCodesOf(batch);
    const names = batchNamesOf(batch);
    const batchCode = String(batch.code || batch.batchCode || codes[0] || "");
    const batchName = String(batch.name || names[0] || "");
    const schedule = Array.isArray(batch.schedule) ? batch.schedule : [];
    const sameFaculty = Boolean(facultyId) && String(batch.facultyId ?? "") === facultyId;

    for (const slot of schedule as SlotLike[]) {
      const day = String(slot.day ?? "").trim();
      const startTime = String(slot.startTime ?? "").trim();
      const workArea = String(slot.workArea ?? "").trim();
      if (!day || !startTime) continue;

      const key = slotConflictKey(day, startTime, workArea);
      if (workArea && wantedSlots.has(key)) {
        const dedupe = `${key}__${batchCode}`;
        if (!seenSlot.has(dedupe)) {
          seenSlot.add(dedupe);
          slotConflicts.push({
            day,
            time: startTime,
            startTime,
            workArea,
            series: String(slot.series ?? ""),
            batchCode,
            batchName,
          });
        }
      }

      if (sameFaculty) {
        const minutes = slotStartMinutes(startTime);
        const facultyKey = `${compact(day)}__${minutes === null ? compact(startTime) : minutes}`;
        if (facultyWanted.has(facultyKey)) {
          const dedupe = `${facultyKey}__${batchCode}`;
          if (!seenFaculty.has(dedupe)) {
            seenFaculty.add(dedupe);
            facultyConflicts.push({
              day,
              time: startTime,
              startTime,
              workArea,
              series: String(slot.series ?? ""),
              batchCode,
              batchName,
            });
          }
        }
      }
    }
  }

  return { slotConflicts, facultyConflicts };
}

/** Unique series codes used by a schedule (legacy compatibility field). */
export function seriesCodesOf(schedule: SlotLike[]): string[] {
  return [
    ...new Set(
      schedule
        .map((slot) => String(slot.series ?? "").trim().toUpperCase())
        .filter(Boolean)
    ),
  ];
}

/** Unique normalised slot keys used by a schedule (legacy compatibility field). */
export function slotKeysOf(schedule: SlotLike[]): string[] {
  return [
    ...new Set(
      schedule
        .filter((slot) => slot.day && slot.startTime && slot.workArea)
        .map((slot) => slotConflictKey(slot.day, slot.startTime, slot.workArea))
    ),
  ];
}
