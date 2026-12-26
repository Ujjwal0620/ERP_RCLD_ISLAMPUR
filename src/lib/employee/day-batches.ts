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

export function employeeHasViewAll(user: EmployeeScope): boolean {
  if (user.role === "SUPER_ADMIN" || user.role === "OFFICE_ADMIN") return true;
  const list = user.permissions || [];
  return list.includes("*") || list.includes("batches.view_all") || list.includes("batches.manage_all");
}

/** Employee identifiers that may legitimately teach a batch or slot. */
export function employeeIdentityKeys(user: EmployeeScope): string[] {
  return [...new Set([text(user.employeeId), text(user.id)].filter(Boolean))];
}

function matchesFacultyRef(value: unknown, keys: string[]): boolean {
  if (!value) return false;
  const normalized = text(value);
  if (!normalized) return false;
  if (keys.includes(normalized)) return true;
  return mongoose.isValidObjectId(normalized)
    ? keys.includes(String(new mongoose.Types.ObjectId(normalized)))
    : false;
}

/** Slot-level ownership first; falls back to batch-level faculty/creator links. */
export function slotMatchesEmployee(slot: AnyObj, user: EmployeeScope): boolean {
  const keys = employeeIdentityKeys(user);
  if (!keys.length) return false;
  if (matchesFacultyRef(slot.facultyId, keys)) return true;
  if (Array.isArray(slot.facultyIds) && slot.facultyIds.some((v) => matchesFacultyRef(v, keys))) return true;
  return false;
}

export function batchLevelMatchesEmployee(batch: AnyObj, user: EmployeeScope): boolean {
  const keys = employeeIdentityKeys(user);
  if (!keys.length) return false;
  if (matchesFacultyRef(batch.facultyId, keys)) return true;
  if (Array.isArray(batch.facultyIds) && batch.facultyIds.some((v) => matchesFacultyRef(v, keys))) return true;
  if (matchesFacultyRef(batch.createdByEmployeeId, keys)) return true;
  if (keys.includes(text(batch.createdByUserId))) return true;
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

  // Batch query stays selective: live batches with today's weekday schedule and
  // (for non-view-all staff) a matching faculty link anywhere on the batch.
  const dayClause = { "schedule.day": weekday };
  const scopeClause: Record<string, unknown> = viewAll || !keys.length
    ? {}
    : {
        $or: [
          { facultyId: keys.filter((k) => mongoose.isValidObjectId(k)).map((k) => new mongoose.Types.ObjectId(k)) },
          { facultyIds: keys.filter((k) => mongoose.isValidObjectId(k)).map((k) => new mongoose.Types.ObjectId(k)) },
          { createdByEmployeeId: keys.filter((k) => mongoose.isValidObjectId(k)).map((k) => new mongoose.Types.ObjectId(k)) },
          { createdByUserId: keys.filter((k) => mongoose.isValidObjectId(k)).map((k) => new mongoose.Types.ObjectId(k)) },
          { "schedule.facultyId": { $in: keys } },
          { "schedule.facultyIds": { $in: keys } },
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
