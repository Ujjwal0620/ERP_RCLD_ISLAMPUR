import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { batchMembershipFilter } from "@/lib/academics/student-batches";
import { slotStartMinutes, LIVE_BATCH_FILTER } from "@/lib/academics/batch-slots";
import { classifyBatchCategory, weekdayNameOfIstDate } from "@/lib/batches/membership";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import StudentAttendance from "@/models/StudentAttendance";

/**
 * Strictly day-wise employee batch service.
 *
 * Scope rules:
 * - Only the IST weekday of `date` (`YYYY-MM-DD`, default today IST) is shown.
 * - Day-wise per-slot faculty (`schedule[].facultyId`) wins over batch-level
 *   faculty (`facultyId`, `facultyIds`, `createdByEmployeeId`, `createdByUserId`).
 * - A teacher never sees another teacher's batches unless `batches.view_all`.
 * - Reads only; no attendance/syllabus/batch writes happen here.
 */

export type EmployeeScope = {
  id?: string;
  employeeId?: string;
  employeeCode?: string;
  name?: string;
  role?: string;
  permissions?: string[];
};

export type DayBatchSlot = {
  day: string;
  startTime: string;
  endTime: string;
  timeSlot: string;
  series: string;
  workArea: string;
  room: string;
  facultyId: string;
  facultyName: string;
  startMinutes: number;
};

export type DayBatchItem = {
  id: string;
  code: string;
  name: string;
  courseCode: string;
  courseName: string;
  series: string[];
  category: "DIPLOMA" | "CODING" | "SCHOOL";
  facultyName: string;
  timeSlot: string;
  room: string;
  listed: number;
  marked: boolean;
  present: number;
  attendanceStatus: "NOT_MARKED" | "PARTIAL" | "COMPLETE";
  startMinutes: number;
  slots: DayBatchSlot[];
  slotFacultyOverride: boolean;
};

type AnyObj = Record<string, unknown>;

const text = (value: unknown) => String(value ?? "").trim();

/** Strictly validate an ObjectId value. Never throws; returns null for "" or junk. */
function toValidObjectId(value: unknown): mongoose.Types.ObjectId | null {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) return value;
  const str = typeof value === "string" ? value.trim() : String(value).trim();
  if (!str || !mongoose.isValidObjectId(str)) return null;
  return new mongoose.Types.ObjectId(str);
}

/** Safe ID extraction for ObjectId/string/populated refs. Never returns "[object Object]". */
function idText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "bigint") return String(value).trim();
  if (value instanceof mongoose.Types.ObjectId) return value.toHexString();
  if (typeof value === "object") {
    const obj = value as { _id?: unknown; id?: unknown; toHexString?: () => string; toString?: () => string };
    if (typeof obj.toHexString === "function") {
      const hex = obj.toHexString();
      if (typeof hex === "string" && /^[a-fA-F0-9]{24}$/.test(hex)) return hex;
    }
    if (obj._id !== undefined && obj._id !== value) {
      const nested = idText(obj._id);
      if (nested) return nested;
    }
    if (obj.id !== undefined && obj.id !== value) {
      const nested = idText(obj.id);
      if (nested) return nested;
    }
    const str = typeof obj.toString === "function" ? obj.toString() : "";
    return str && str !== "[object Object]" ? str.trim() : "";
  }
  return "";
}

export function employeeHasViewAll(user: EmployeeScope): boolean {
  const role = String(user.role || "").trim().toUpperCase();
  if (role === "SUPER_ADMIN" || role === "OFFICE_ADMIN") return true;
  const list = user.permissions || [];
  return list.includes("*") || list.includes("batches.view_all") || list.includes("batches.manage_all");
}

/** Employee identifiers (ObjectId, code, creator links) that may teach a batch or slot. */
export function employeeIdentityKeys(user: EmployeeScope): string[] {
  const code = text(user.employeeCode);
  const raw = [idText(user.employeeId), idText(user.id), code, code.toUpperCase()].filter(Boolean);
  // Also include ObjectId-normalized forms for robustness.
  const expanded = new Set<string>();
  for (const v of raw) {
    expanded.add(v);
    if (mongoose.isValidObjectId(v)) expanded.add(String(new mongoose.Types.ObjectId(v)));
  }
  return [...expanded];
}

/** Full-name keys used only as a legacy fallback when a batch stores no faculty id. */
function employeeNameKeys(user: EmployeeScope): string[] {
  const name = text(user.name).toLowerCase().replace(/\s+/g, " ");
  return name ? [name] : [];
}

function normalizeName(value: unknown): string {
  return text(value).toLowerCase().replace(/\s+/g, " ");
}

function hasAnyFacultyId(value: unknown): boolean {
  if (Array.isArray(value)) return value.some((v) => Boolean(idText(v)));
  return Boolean(idText(value));
}

function matchesFacultyRef(value: unknown, keys: string[]): boolean {
  if (!value) return false;
  if (Array.isArray(value)) return value.some((v) => matchesFacultyRef(v, keys));
  const normalized = idText(value);
  if (!normalized) return false;
  if (keys.includes(normalized)) return true;
  if (mongoose.isValidObjectId(normalized)) {
    const hex = String(new mongoose.Types.ObjectId(normalized));
    if (keys.includes(hex)) return true;
  }
  // Fallback: name/code match only when value is a plain non-object-id string.
  const raw = typeof value === "string" ? value.trim() : "";
  return Boolean(raw && keys.includes(raw));
}

/** Slot-level ownership first; falls back to batch-level faculty/creator links. */
export function slotMatchesEmployee(slot: AnyObj, user: EmployeeScope): boolean {
  const keys = employeeIdentityKeys(user);
  if (keys.length) {
    if (matchesFacultyRef(slot.facultyId, keys)) return true;
    if (Array.isArray(slot.facultyIds) && slot.facultyIds.some((v) => matchesFacultyRef(v, keys))) return true;
  }
  // Legacy name-only slot: match only when the slot stores no faculty id at all.
  if (!hasAnyFacultyId(slot.facultyId) && !hasAnyFacultyId(slot.facultyIds)) {
    const names = employeeNameKeys(user);
    if (names.length && names.includes(normalizeName(slot.facultyName))) return true;
  }
  return false;
}

export function batchLevelMatchesEmployee(batch: AnyObj, user: EmployeeScope): boolean {
  const keys = employeeIdentityKeys(user);
  if (keys.length) {
    if (matchesFacultyRef(batch.facultyId, keys)) return true;
    if (Array.isArray(batch.facultyIds) && batch.facultyIds.some((v) => matchesFacultyRef(v, keys))) return true;
    if (matchesFacultyRef(batch.createdByEmployeeId, keys)) return true;
    if (matchesFacultyRef(batch.createdByUserId, keys)) return true;
  }
  // Legacy name-only batch: match only when no batch-level faculty id exists.
  if (!hasAnyFacultyId(batch.facultyId) && !hasAnyFacultyId(batch.facultyIds)) {
    const names = employeeNameKeys(user);
    if (names.length && names.includes(normalizeName(batch.facultyName))) return true;
  }
  return false;
}

export function canEmployeeAccessBatch(user: EmployeeScope, batch: AnyObj): boolean {
  if (employeeHasViewAll(user)) return true;
  const schedule = Array.isArray(batch.schedule) ? (batch.schedule as AnyObj[]) : [];
  if (schedule.some((slot) => slotMatchesEmployee(slot, user))) return true;
  return batchLevelMatchesEmployee(batch, user);
}

function formatSlot(slot: AnyObj): DayBatchSlot {
  const startTime = text(slot.startTime);
  const endTime = text(slot.endTime);
  return {
    day: text(slot.day),
    startTime,
    endTime,
    timeSlot: endTime ? `${startTime} – ${endTime}` : startTime,
    series: text(slot.series).toUpperCase(),
    workArea: text(slot.workArea),
    room: text(slot.room),
    facultyId: text(slot.facultyId),
    facultyName: text(slot.facultyName),
    startMinutes: slotStartMinutes(startTime) ?? 24 * 60,
  };
}

/** Day slots owned by this teacher, with per-slot faculty precedence. */
export function ownedSlotsForDay(batch: AnyObj, weekday: string, user: EmployeeScope): DayBatchSlot[] {
  const schedule = Array.isArray(batch.schedule) ? (batch.schedule as AnyObj[]) : [];
  const daySlots = schedule
    .filter((slot) => text(slot.day).toLowerCase() === weekday.toLowerCase())
    .map(formatSlot)
    .sort((a, b) => a.startMinutes - b.startMinutes || a.timeSlot.localeCompare(b.timeSlot));

  const dayOwned = daySlots.filter((slot) => slotMatchesEmployee(slot, user));
  if (dayOwned.length) return dayOwned;
  if (!batchLevelMatchesEmployee(batch, user) && !employeeHasViewAll(user)) return [];
  return daySlots;
}

export async function loadEmployeeDayBatches(input: {
  user: EmployeeScope;
  date: string;
}): Promise<{
  date: string;
  weekday: string;
  viewAll: boolean;
  items: DayBatchItem[];
}> {
  const { user, date } = input;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !weekdayNameOfIstDate(date)) {
    throw new Error("Invalid IST date. Expected YYYY-MM-DD.");
  }
  await connectToDatabase();
  const weekday = weekdayNameOfIstDate(date);
  const viewAll = employeeHasViewAll(user);
  const keys = employeeIdentityKeys(user);
  const rawName = text(user.name);
  const nameRegex = rawName
    ? new RegExp(`^${rawName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}$`, "i")
    : null;

  // Batch query stays selective: live batches with today's weekday schedule and
  // (for non-view-all staff) a matching faculty link anywhere on the batch.
  const scopeObjectIds = keys
    .map((k) => toValidObjectId(k))
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));
  const dayClause = { "schedule.day": weekday };
  const scopeClause: Record<string, unknown> = viewAll || (!keys.length && !nameRegex)
    ? {}
    : {
        $or: [
          // ObjectId fields: pass only validated ObjectIds, never "".
          ...(scopeObjectIds.length ? [
            { facultyId: { $in: scopeObjectIds } },
            { facultyIds: { $in: scopeObjectIds } },
            { createdByEmployeeId: { $in: scopeObjectIds } },
            { createdByUserId: { $in: scopeObjectIds } },
          ] : []),
          // schedule[].facultyId is a String in the schema.
          ...(keys.length ? [
            { "schedule.facultyId": { $in: keys } },
            { "schedule.facultyIds": { $in: keys } },
          ] : []),
          ...(nameRegex ? [
            // Legacy batches that store only a faculty display name. The
            // batch-level facultyId is an ObjectId path, so never query it with
            // "" — only check missing/null. schedule.facultyId is a String.
            {
              $and: [
                { $or: [{ facultyId: { $exists: false } }, { facultyId: null }] },
                { $or: [{ facultyIds: { $exists: false } }, { facultyIds: { $size: 0 } }, { facultyIds: null }] },
                { facultyName: nameRegex },
              ],
            },
            {
              schedule: {
                $elemMatch: {
                  $and: [
                    { $or: [{ facultyId: { $exists: false } }, { facultyId: null }, { facultyId: "" }] },
                    { facultyName: nameRegex },
                  ],
                },
              },
            },
          ] : []),
        ],
      };

  const batches = await Batch.find({ ...LIVE_BATCH_FILTER, ...dayClause, ...scopeClause })
    .select("_id code batchCode name courseCode courseName facultyId facultyIds facultyName createdByEmployeeId createdByUserId schedule series status active")
    .sort({ createdAt: -1 })
    .limit(400)
    .lean() as unknown as AnyObj[];

  const items: DayBatchItem[] = [];
  for (const batch of batches) {
    const slots = ownedSlotsForDay(batch, weekday, user);
    if (!slots.length) continue;
    const batchId = String(batch._id);
    const code = text(batch.code || batch.batchCode).toUpperCase();
    const series = [...new Set([
      ...(Array.isArray(batch.series) ? batch.series.map((v) => text(v).toUpperCase()) : []),
      ...slots.map((slot) => slot.series),
    ].filter(Boolean))];

    items.push({
      id: batchId,
      code,
      name: text(batch.name),
      courseCode: text(batch.courseCode).toUpperCase(),
      courseName: text(batch.courseName),
      series,
      category: classifyBatchCategory({ series, code, courseCode: batch.courseCode, courseName: batch.courseName }),
      facultyName: text(batch.facultyName) || slots.find((s) => s.facultyName)?.facultyName || "",
      timeSlot: slots.map((s) => s.timeSlot).join(" / "),
      room: [...new Set(slots.map((s) => s.room).filter(Boolean))].join(", "),
      listed: 0,
      marked: false,
      present: 0,
      attendanceStatus: "NOT_MARKED",
      startMinutes: slots[0]?.startMinutes ?? 24 * 60,
      slots,
      slotFacultyOverride: slots.some((slot) => matchesFacultyRef(slot.facultyId, keys)),
    });
  }

  items.sort((a, b) => a.startMinutes - b.startMinutes || a.code.localeCompare(b.code));

  if (!items.length) return { date, weekday, viewAll, items };

  const objectIds = items.map((item) => new mongoose.Types.ObjectId(item.id));
  const [studentCounts, attendanceRows] = await Promise.all([
    Student.aggregate([
      { $match: { $or: [{ batchId: { $in: objectIds } }, { batchIds: { $in: objectIds } }] } },
      {
        $project: {
          keys: {
            $setUnion: [
              { $ifNull: ["$batchIds", []] },
              { $cond: [{ $ifNull: ["$batchId", false] }, ["$batchId"], []] },
            ],
          },
        },
      },
      { $unwind: "$keys" },
      { $match: { keys: { $in: objectIds } } },
      { $group: { _id: "$keys", count: { $sum: 1 } } },
    ]).catch(() => [] as Array<{ _id: mongoose.Types.ObjectId; count: number }>),
    StudentAttendance.find({ batchId: { $in: objectIds }, date, subject: "" })
      .select("batchId records")
      .lean() as unknown as AnyObj[],
  ]);

  const countByBatch = new Map<string, number>();
  for (const row of studentCounts) countByBatch.set(String(row._id), Number(row.count || 0));
  const attendanceByBatch = new Map<string, AnyObj>();
  for (const row of attendanceRows) attendanceByBatch.set(String(row.batchId), row);

  for (const item of items) {
    const listed = countByBatch.get(item.id) || 0;
    const row = attendanceByBatch.get(item.id);
    const records = Array.isArray(row?.records) ? (row?.records as AnyObj[]) : [];
    const present = records.filter((r) => r.status === "PRESENT" || r.status === "LATE").length;
    item.listed = listed;
    item.marked = Boolean(row);
    item.present = present;
    item.attendanceStatus = !row ? "NOT_MARKED" : listed > 0 && present >= listed ? "COMPLETE" : "PARTIAL";
  }

  return { date, weekday, viewAll, items };
}

export { batchMembershipFilter };
