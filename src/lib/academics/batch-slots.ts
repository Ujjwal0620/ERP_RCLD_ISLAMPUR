import mongoose from "mongoose";
import Batch from "@/models/Batch";
import Employee from "@/models/Employee";
import { batchCodesOf, batchNamesOf } from "@/lib/academics/student-batches";
import { getSeriesPair } from "@/lib/timetable";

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
  facultyId?: unknown;
  facultyName?: unknown;
};

export type SlotConflict = {
  day: string;
  time: string;
  startTime: string;
  workArea: string;
  series: string;
  batchCode: string;
  batchName: string;
  facultyId?: string;
  facultyName?: string;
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

export function isSchoolSeries(series: unknown): boolean {
  return /^S\d+/i.test(String(series ?? "").trim());
}
export function isRoboticsSeries(series: unknown): boolean {
  return /^R\d+/i.test(String(series ?? "").trim());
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
  const wantedSlots = new Map<string, { day: string; startTime: string; workArea: string; series: string }>();
  for (const slot of input.schedule) {
    const day = String(slot.day ?? "").trim();
    const startTime = String(slot.startTime ?? "").trim();
    const workArea = String(slot.workArea ?? "").trim();
    if (!day || !startTime || !workArea) continue;
    wantedSlots.set(slotConflictKey(day, startTime, workArea), {
      day,
      startTime,
      workArea,
      series: String(slot.series ?? "").trim().toUpperCase(),
    });
  }

  const batchFacultyId = String(input.facultyId ?? "").trim();
  const facultyIds = new Set<string>();
  if (batchFacultyId) facultyIds.add(batchFacultyId);

  // facultyId -> (day+start key) -> slot info. A conflict exists when another
  // live batch teaches the same faculty at the same day/start, either at batch
  // level or on that specific day (per-slot faculty).
  const facultyWanted = new Map<string, Map<string, { day: string; startTime: string; workArea: string }>>();
  const addFacultyWant = (facultyId: string, day: string, startTime: string, workArea: string) => {
    const minutes = slotStartMinutes(startTime);
    const key = `${compact(day)}__${minutes === null ? compact(startTime) : minutes}`;
    const slots = facultyWanted.get(facultyId) ?? new Map();
    slots.set(key, { day, startTime, workArea });
    facultyWanted.set(facultyId, slots);
  };

  for (const slot of input.schedule) {
    const day = String(slot.day ?? "").trim();
    const startTime = String(slot.startTime ?? "").trim();
    if (!day || !startTime) continue;
    const workArea = String(slot.workArea ?? "").trim();
    if (batchFacultyId) addFacultyWant(batchFacultyId, day, startTime, workArea);
    const slotFacultyId = String(slot.facultyId ?? "").trim();
    if (slotFacultyId) {
      facultyIds.add(slotFacultyId);
      addFacultyWant(slotFacultyId, day, startTime, workArea);
    }
  }

  if (!wantedSlots.size && !facultyIds.size) return { slotConflicts: [], facultyConflicts: [] };

  const filter: Record<string, unknown> = { ...LIVE_BATCH_FILTER };
  if (input.excludeId && mongoose.isValidObjectId(input.excludeId)) filter._id = { $ne: input.excludeId };

  const batches = await Batch.find(filter)
    .select("code batchCode name facultyId facultyName status active schedule")
    .lean();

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
    const batchFaculty = String(batch.facultyId ?? "").trim();

    for (const slot of schedule as SlotLike[]) {
      const day = String(slot.day ?? "").trim();
      const startTime = String(slot.startTime ?? "").trim();
      const workArea = String(slot.workArea ?? "").trim();
      if (!day || !startTime) continue;

      const key = slotConflictKey(day, startTime, workArea);
      const seriesCode = String(slot.series ?? "").trim().toUpperCase();
      const wanted = wantedSlots.get(key);
      // School (S-series) allows multiple batches in the same room/slot with different teachers.
      // Keep A/B/C/R (incl. Robotics) strictly exclusive by room/slot.
      const existingIsSchool = /^S\d+/i.test(seriesCode);
      const wantedIsSchool = /^S\d+/i.test(String(wanted?.series ?? ""));
      const isSchoolRoomShare = existingIsSchool && wantedIsSchool;
      if (workArea && wanted && !isSchoolRoomShare) {
        const dedupe = `${key}__${batchCode}`;
        if (!seenSlot.has(dedupe)) {
          seenSlot.add(dedupe);
          slotConflicts.push({
            day,
            time: startTime,
            startTime,
            workArea,
            series: seriesCode,
            batchCode,
            batchName,
          });
        }
      }

      if (!facultyIds.size) continue;
      const minutes = slotStartMinutes(startTime);
      const facultyKey = `${compact(day)}__${minutes === null ? compact(startTime) : minutes}`;
      const slotFaculty = String(slot.facultyId ?? "").trim();
      const owners = [batchFaculty, slotFaculty].filter(Boolean);
      for (const ownerId of new Set(owners)) {
        if (!facultyIds.has(ownerId)) continue;
        if (!facultyWanted.get(ownerId)?.has(facultyKey)) continue;
        const dedupe = `${facultyKey}__${ownerId}__${batchCode}`;
        if (seenFaculty.has(dedupe)) continue;
        seenFaculty.add(dedupe);
        facultyConflicts.push({
          day,
          time: startTime,
          startTime,
          workArea,
          series: String(slot.series ?? ""),
          batchCode,
          batchName,
          facultyId: ownerId,
          facultyName: ownerId === batchFaculty
            ? String(batch.facultyName ?? "")
            : String(slot.facultyName ?? batch.facultyName ?? ""),
        });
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

/**
 * Resolve the display name of every per-day slot faculty from the Employee
 * master, so the stored schedule can never carry a stale/blank name. Unknown
 * or invalid ids are cleared (the slot then falls back to batch faculty).
 */

/**
 * Server-side enforcement: expand any slot that carries a known RCLD series code
 * into its full Theory+Lab pair (2 hourly slots). This guarantees a batch can
 * never be saved with only half of a paired series, even if a client sends a
 * partial schedule. Unknown/manual series rows are preserved as-is.
 *
 * - Dedupes by (day,startTime,workArea,series).
 * - Preserves an existing row's room/note/faculty when it matches a pair slot.
 * - Fills missing faculty from the batch-level faculty.
 */
export function expandScheduleSeriesPairs<T extends SlotLike>(slots: T[], defaults?: { facultyId?: string; facultyName?: string; room?: string }): T[] {
  const byKey = new Map<string, T>();
  const keyOf = (s: SlotLike) => `${String(s.day ?? "").trim().toLowerCase()}__${String(s.startTime ?? "").trim().toLowerCase()}__${String(s.workArea ?? "").trim().toLowerCase()}__${String(s.series ?? "").trim().toUpperCase()}`;

  // Index existing rows so we can preserve room/note/faculty overrides.
  for (const slot of slots) {
    byKey.set(keyOf(slot), { ...slot });
  }

  const out: T[] = [];
  const seen = new Set<string>();

  const push = (slot: T) => {
    const k = keyOf(slot);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(slot);
  };

  for (const slot of slots) {
    const series = String(slot.series ?? "").trim().toUpperCase();
    const pair = getSeriesPair(series);
    if (!pair) {
      // Manual/unknown row: keep as-is (normalized later).
      push({ ...slot, series } as T);
      continue;
    }
    for (const pslot of pair.slots) {
      const k = `${pslot.day}__${pslot.time}__${pslot.slot}__${pslot.series}`.toLowerCase();
      const existing = byKey.get(k);
      const merged = {
        ...(existing || {}),
        ...(slot && !existing ? {} : {}),
        day: pslot.day,
        startTime: pslot.time,
        // Keep existing endTime if meaningful, else same as start label (UI uses start label).
        endTime: String((existing as SlotLike | undefined)?.endTime || (slot as SlotLike).endTime || pslot.time),
        workArea: pslot.slot,
        series: pslot.series,
        room: String((existing as SlotLike | undefined)?.room ?? (slot as SlotLike).room ?? defaults?.room ?? "").trim(),
        note: String((existing as SlotLike | undefined)?.note ?? (slot as SlotLike).note ?? "").trim(),
        facultyId: String((existing as SlotLike | undefined)?.facultyId ?? (slot as SlotLike).facultyId ?? defaults?.facultyId ?? "").trim(),
        facultyName: String((existing as SlotLike | undefined)?.facultyName ?? (slot as SlotLike).facultyName ?? defaults?.facultyName ?? "").trim(),
      } as T;
      // Preserve any extra fields from existing row.
      push(merged);
    }
  }

  return out;
}
export async function resolveSlotFacultyNames<T extends SlotLike>(slots: T[]): Promise<T[]> {
  const ids = [...new Set(slots.map((slot) => String(slot.facultyId ?? "").trim()).filter((id) => mongoose.isValidObjectId(id)))];
  if (!ids.length) {
    return slots.map((slot) => ({ ...slot, facultyId: "", facultyName: "" }));
  }

  const employees = await Employee.find({ _id: { $in: ids } })
    .select("_id fullName")
    .lean();
  const nameById = new Map<string, string>();
  for (const employee of employees as Array<{ _id: unknown; fullName?: string }>) {
    nameById.set(String(employee._id), String(employee.fullName || ""));
  }

  return slots.map((slot) => {
    const id = String(slot.facultyId ?? "").trim();
    const name = nameById.get(id);
    return name === undefined
      ? { ...slot, facultyId: "", facultyName: "" }
      : { ...slot, facultyId: id, facultyName: name };
  });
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
