import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import {
  endOfIstMonthExclusive,
  isIstDateKey,
  istDateKey,
  startOfIstMonth,
  todayIstDate,
} from "@/lib/ist-date";
import { LIVE_BATCH_FILTER } from "@/lib/academics/batch-slots";
import { classifyBatchCategory, classifyCourseCategory, weekdayNameOfIstDate } from "@/lib/batches/membership";
import { employeeHasViewAll, type EmployeeScope } from "@/lib/employee/day-batches";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import Employee from "@/models/Employee";
import IdCardIssue from "@/models/IdCardIssue";
import Student from "@/models/Student";
import StudentAttendance from "@/models/StudentAttendance";
import StudentMovementLog from "@/models/StudentMovementLog";

/**
 * Exact-format Daily Student & Batch Attendance Report.
 *
 * STRICTLY READ-ONLY. Every boundary is IST (Asia/Kolkata). All metrics are
 * derived from live operational collections through batched queries so there
 * is no N+1 and no mutation of fees, payments, attendance or history.
 *
 * Metric definitions (also exposed as hover tooltips in the UI):
 * - Date: DD-MM-YYYY of the selected IST day.
 * - Listed Students: deduplicated unique ACTIVE students enrolled in the
 *   batches of this scope (a student in 2 batches is counted once here, while
 *   each batch's own attendance sheet still has one seat for them).
 * - Total Present: unique listed students marked PRESENT (or LATE) at least
 *   once in the Monday–Sunday IST week containing the selected date.
 * - Today's Present (X/Y): X = distinct PRESENT/LATE records on the selected
 *   date in batches scheduled that day; Y = listed seats in those batches
 *   (multi-batch seats included). Safe `0/0` when nothing is scheduled.
 * - ID Card Issued (today/total): `IdCardIssue` downloads for listed students,
 *   by IST `issuedAt` date = selected day / all-time.
 * - Dropout (today/month): deduplicated DROPPED_OUT movement events affecting
 *   scope batches, by IST `effectiveDate` = selected day / selected month.
 * - Admission (today/month): listed students whose IST admission date is the
 *   selected day / selected month.
 * - Referral Form Collected (today/month): listed students admitted with a
 *   referral source (`referralId`, `referralName` or `reference`), by IST
 *   admission date = selected day / selected month.
 */

export type ReportCategory = "DIPLOMA" | "CODING" | "SCHOOL";
export const REPORT_CATEGORIES: ReportCategory[] = ["DIPLOMA", "CODING", "SCHOOL"];
export const CATEGORY_LABELS: Record<ReportCategory, string> = {
  DIPLOMA: "Diploma (A/B)",
  CODING: "Coding (C / Robotics · SM I–VI)",
  SCHOOL: "School (S)",
};
export const SERIES_BOUNDS: Record<ReportCategory, string> = {
  DIPLOMA: "A1–A48, B1–B48",
  CODING: "C1–C20 / R1–R35",
  SCHOOL: "S1–S24",
};

export type ReportMetrics = {
  listedStudents: number;
  totalPresent: number;
  todayPresent: number;
  todayListedSeats: number;
  idCardIssuedToday: number;
  idCardIssuedTotal: number;
  dropoutToday: number;
  dropoutMonth: number;      // total dropout count in scope
  admissionToday: number;
  admissionMonth: number;    // total students in scope/category (all-time listed)
  referralToday: number;
  referralMonth: number;
};

export type BatchAttendanceRow = {
  id: string;
  code: string;
  name: string;
  series: string[];
  category: ReportCategory;
  courseCode: string;
  courseName: string;
  teacherId: string;
  teacherName: string;
  timeSlot: string;
  startMinutes: number;
  room: string;
  scheduledToday: boolean;
  listedStudents: number;
  totalPresent: number;
  todayPresent: number;
  todayListedSeats: number;
  idCardIssuedToday: number;
  idCardIssuedTotal: number;
  dropoutToday: number;
  dropoutMonth: number;
  admissionToday: number;
  admissionMonth: number;
  referralToday: number;
  referralMonth: number;
  attendanceStatus: "NOT_MARKED" | "PARTIAL" | "COMPLETE";
};

export type TeacherAttendanceRow = {
  employeeId: string;
  name: string;
  department: string;
  designation: string;
  metrics: ReportMetrics;
  categories: Record<ReportCategory, ReportMetrics>;
  batches: BatchAttendanceRow[];
};

export type DailyStudentSummary = {
  ok: true;
  date: string;
  dateLabel: string;
  weekStart: string;
  weekEnd: string;
  monthKey: string;
  monthBanner: string;
  today: string;
  scope: {
    viewAll: boolean;
    employeeId: string;
    employeeName: string;
  };
  seriesBounds: Record<ReportCategory, string>;
  categoryLabels: Record<ReportCategory, string>;
  dayTotal: ReportMetrics;
  categories: Record<ReportCategory, ReportMetrics>;
  teachers: TeacherAttendanceRow[];
  batches: BatchAttendanceRow[];
};

type AnyObj = Record<string, unknown>;
const str = (value: unknown) => String(value ?? "").trim();

function emptyMetrics(): ReportMetrics {
  return {
    listedStudents: 0,
    totalPresent: 0,
    todayPresent: 0,
    todayListedSeats: 0,
    idCardIssuedToday: 0,
    idCardIssuedTotal: 0,
    dropoutToday: 0,
    dropoutMonth: 0,
    admissionToday: 0,
    admissionMonth: 0,
    referralToday: 0,
    referralMonth: 0,
  };
}

function shiftDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function weekRangeOf(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const start = shiftDateKey(dateKey, mondayOffset);
  return { start, end: shiftDateKey(start, 6) };
}

function labelDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-");
  return `${d}-${m}-${y}`;
}

function monthBannerOf(dateKey: string): string {
  const monthKey = dateKey.slice(0, 7);
  const [year, month] = monthKey.split("-");
  const name = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(Number(year), Number(month) - 1, 1)));
  return `${name} - ${year}`;
}

function admissionKeyOf(student: AnyObj): string {
  return istDateKey(student.admissionDate || student.dateOfAdmission || student.currentAdmissionDate || student.createdAt);
}

function hasReferral(student: AnyObj): boolean {
  return Boolean(str(student.referralId) || str(student.referralName) || str(student.reference));
}

function facultyKeysOf(batch: AnyObj): string[] {
  const keys = [str(batch.facultyId), str(batch.createdByEmployeeId), str(batch.createdByUserId)];
  if (Array.isArray(batch.facultyIds)) keys.push(...batch.facultyIds.map(str));
  return [...new Set(keys.filter(Boolean))];
}

function primaryFacultyId(batch: AnyObj, daySlots: AnyObj[]): string {
  const slotIds = daySlots.map((s) => str(s.facultyId)).filter(Boolean);
  if (slotIds.length) return slotIds[0];
  const level = facultyKeysOf(batch).filter((id) => mongoose.isValidObjectId(id));
  return level[0] || "";
}

function slotLabel(slots: AnyObj[]): string {
  return slots.map((s) => {
    const start = str(s.startTime);
    const end = str(s.endTime);
    return end ? `${start} – ${end}` : start;
  }).filter(Boolean).join(" / ");
}

function startMinutesOf(slot: AnyObj): number {
  const text = str(slot.startTime).toLowerCase();
  const match = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/.exec(text);
  if (!match) return 24 * 60;
  let hours = Number(match[1]);
  const minutes = Number(match[2] || "0");
  if (match[3] === "pm" && hours < 12) hours += 12;
  if (match[3] === "am" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

export async function loadDailyStudentSummary(input: {
  date?: string | null;
  user: EmployeeScope;
}): Promise<DailyStudentSummary> {
  const date = input.date ? input.date.trim() : todayIstDate();
  if (!isIstDateKey(date)) throw new Error("Invalid IST date. Expected YYYY-MM-DD.");
  await connectToDatabase();

  const today = todayIstDate();
  const weekday = weekdayNameOfIstDate(date);
  const { start: weekStart, end: weekEnd } = weekRangeOf(date);
  const monthKey = date.slice(0, 7);
  const monthStart = startOfIstMonth(monthKey);
  const monthEnd = endOfIstMonthExclusive(monthKey);
  const viewAll = employeeHasViewAll(input.user);
  const scopeKeys = [...new Set([
    str(input.user.employeeId),
    str(input.user.id),
  ].filter((id) => mongoose.isValidObjectId(id)))];

  const [rawBatches, employees, courses] = await Promise.all([
    Batch.find(LIVE_BATCH_FILTER)
      .select("_id code batchCode name series schedule courseCode courseName facultyId facultyIds facultyName createdByEmployeeId createdByUserId status active")
      .sort({ createdAt: -1 })
      .limit(1000)
      .lean() as unknown as AnyObj[],
    Employee.find({ isDeleted: { $ne: true } })
      .select("_id employeeId fullName department designation status")
      .lean() as unknown as AnyObj[],
    Course.find({}).select("code name category courseCategory type stream").lean().catch(() => []) as unknown as AnyObj[],
  ]);

  const courseCategory = new Map<string, ReportCategory>();
  for (const course of courses) {
    const cat = classifyCourseCategory(course);
    for (const key of [str(course.code), str(course.name)].map((v) => v.toLowerCase()).filter(Boolean)) {
      courseCategory.set(key, cat);
    }
  }

  const employeeById = new Map<string, AnyObj>();
  for (const emp of employees) employeeById.set(str(emp._id), emp);

  const allBatches: BatchAttendanceRow[] = [];
  const scheduledTodayIds = new Set<string>();
  for (const batch of rawBatches) {
    const schedule = Array.isArray(batch.schedule) ? (batch.schedule as AnyObj[]) : [];
    const daySlots = schedule
      .filter((s) => str(s.day).toLowerCase() === weekday.toLowerCase())
      .sort((a, b) => startMinutesOf(a) - startMinutesOf(b));
    const scheduledToday = daySlots.length > 0;
    const batchKeys = facultyKeysOf(batch);
    const daySlotKeys = daySlots.map((s) => str(s.facultyId)).filter(Boolean);
    // Day-wise per-slot faculty wins; batch-level links are the fallback.
    const ownedKeys = daySlotKeys.length ? daySlotKeys : batchKeys;
    if (!viewAll && !ownedKeys.some((key) => scopeKeys.includes(key))) continue;

    const series = [...new Set([
      ...(Array.isArray(batch.series) ? batch.series.map(str).map((s) => s.toUpperCase()) : []),
      ...daySlots.map((s) => str(s.series).toUpperCase()),
    ].filter(Boolean))];
    const code = str(batch.code || batch.batchCode).toUpperCase();
    const teacherId = primaryFacultyId(batch, daySlots);
    const teacher = employeeById.get(teacherId);
    const id = str(batch._id);
    if (scheduledToday) scheduledTodayIds.add(id);

    allBatches.push({
      id,
      code,
      name: str(batch.name),
      series,
      category: classifyBatchCategory({
        series,
        code,
        courseCode: batch.courseCode,
        courseName: batch.courseName,
      }, courseCategory),
      courseCode: str(batch.courseCode).toUpperCase(),
      courseName: str(batch.courseName),
      teacherId,
      teacherName: str(teacher?.fullName || batch.facultyName),
      timeSlot: slotLabel(daySlots),
      startMinutes: daySlots.length ? startMinutesOf(daySlots[0]) : 24 * 60,
      room: [...new Set(daySlots.map((s) => str(s.room)).filter(Boolean))].join(", "),
      scheduledToday,
      listedStudents: 0,
      totalPresent: 0,
      todayPresent: 0,
      todayListedSeats: 0,
      idCardIssuedToday: 0,
      idCardIssuedTotal: 0,
      dropoutToday: 0,
      dropoutMonth: 0,
      admissionToday: 0,
      admissionMonth: 0,
      referralToday: 0,
      referralMonth: 0,
      attendanceStatus: "NOT_MARKED",
    });
  }

  const batchIds = allBatches.map((b) => b.id);
  const codes = [...new Set(allBatches.map((b) => b.code).filter(Boolean))];
  const objectIds = batchIds.map((id) => new mongoose.Types.ObjectId(id));

  // Single batched membership read for every live batch in scope.
  const studentRows: AnyObj[] = objectIds.length
    ? await Student.aggregate([
        {
          $match: {
            $or: [
              { batchId: { $in: objectIds } },
              { batchIds: { $in: objectIds } },
              ...(codes.length ? [{
                $and: [
                  { batchCode: { $in: codes } },
                  { $or: [{ batchId: { $exists: false } }, { batchId: null }] },
                  { $or: [{ batchIds: { $exists: false } }, { batchIds: { $size: 0 } }, { batchIds: null }] },
                ],
              }] : []),
            ],
          },
        },
        {
          $project: {
            _id: 1,
            fullName: 1,
            studentName: 1,
            stCode: 1,
            batchId: 1,
            batchCode: 1,
            batchIds: 1,
            batchCodes: 1,
            admissionDate: 1,
            dateOfAdmission: 1,
            currentAdmissionDate: 1,
            createdAt: 1,
            referralId: 1,
            referralName: 1,
            reference: 1,
            marketingEmployeeId: 1,
            status: 1,
            archived: 1,
            keys: {
              $setUnion: [
                { $ifNull: ["$batchIds", []] },
                { $cond: [{ $ifNull: ["$batchId", false] }, ["$batchId"], []] },
                { $cond: [{ $ifNull: ["$batchCode", false] }, ["$batchCode"], []] },
              ],
            },
          },
        },
        { $unwind: "$keys" },
      ]).catch(() => [] as AnyObj[])
    : [];

  const studentById = new Map<string, AnyObj>();
  const batchStudents = new Map<string, Set<string>>();
  for (const row of studentRows) {
    if (String(row.status || "").toUpperCase() === "ARCHIVED" || row.archived === true) continue;
    const sid = str(row._id);
    studentById.set(sid, row);
    const key = str(row.keys);
    const batchId = objectIds.some((o) => String(o) === key)
      ? key
      : allBatches.find((b) => b.code === key.toUpperCase())?.id;
    if (!batchId) continue;
    const set = batchStudents.get(batchId) || new Set<string>();
    set.add(sid);
    batchStudents.set(batchId, set);
  }

  // Attendance for the full IST Monday–Sunday week in one read.
  const attendanceRows: AnyObj[] = objectIds.length
    ? await StudentAttendance.find({
        batchId: { $in: objectIds },
        date: { $gte: weekStart, $lte: weekEnd },
      }).select("batchId date records").lean() as unknown as AnyObj[]
    : [];

  const weekPresent = new Map<string, Set<string>>();
  const todayPresent = new Map<string, Set<string>>();
  const attendanceMarked = new Set<string>();
  const addPresent = (map: Map<string, Set<string>>, batchId: string, studentId: string) => {
    const set = map.get(batchId) || new Set<string>();
    set.add(studentId);
    map.set(batchId, set);
  };
  for (const row of attendanceRows) {
    const bid = str(row.batchId);
    const dateKey = str(row.date);
    if (!bid || !dateKey) continue;
    const records = Array.isArray(row.records) ? (row.records as AnyObj[]) : [];
    const present = records
      .filter((r) => ["PRESENT", "LATE"].includes(str(r.status).toUpperCase()))
      .map((r) => str(r.studentId))
      .filter(Boolean);
    if (!records.length) continue;
    attendanceMarked.add(bid);
    for (const sid of present) {
      addPresent(weekPresent, bid, sid);
      if (dateKey === date) addPresent(todayPresent, bid, sid);
    }
  }

  // ID card issues for listed students (union of IdCardIssue log + Student issued fields).
  // totalIssuedTillDate = cumulative unique students issued till end of selected IST date.
  const listedStudentIds = [...studentById.keys()].map((id) => new mongoose.Types.ObjectId(id));
  const dateEndExclusive = new Date(`${date}T00:00:00.000+05:30`);
  // end of selected IST day
  const dateEndExclusiveNext = new Date(dateEndExclusive.getTime() + 24 * 60 * 60 * 1000);

  const [issueRows, issuedStudents] = await Promise.all([
    listedStudentIds.length
      ? IdCardIssue.aggregate([
          { $match: { studentId: { $in: listedStudentIds }, status: "Downloaded" } },
          {
            $group: {
              _id: "$studentId",
              total: {
                $sum: {
                  $cond: [
                    { $and: [{ $ne: ["$issuedAt", null] }, { $lt: ["$issuedAt", dateEndExclusiveNext] }] },
                    1, 0,
                  ],
                },
              },
              today: {
                $sum: {
                  $cond: [
                    { $eq: [{ $dateToString: { format: "%Y-%m-%d", date: "$issuedAt", timezone: "Asia/Kolkata" } }, date] },
                    1, 0,
                  ],
                },
              },
              anyTotal: { $sum: 1 },
            },
          },
        ]).catch(() => [] as Array<{ _id: mongoose.Types.ObjectId; today: number; total: number; anyTotal: number }>)
      : Promise.resolve([] as Array<{ _id: mongoose.Types.ObjectId; today: number; total: number; anyTotal: number }>),
    listedStudentIds.length
      ? Student.find({
          _id: { $in: listedStudentIds },
          $or: [
            { idCardNumber: { $nin: [null, ""] } },
            { idCardNo: { $nin: [null, ""] } },
            { isDownloaded: true },
            { isIdDownloaded: true },
          ],
        })
          .select("_id idIssuedAt lastDownloadedAt idCardNumber idCardNo isDownloaded isIdDownloaded")
          .lean()
          .catch(() => [] as AnyObj[])
      : Promise.resolve([] as AnyObj[]),
  ]);

  const issuesByStudent = new Map<string, { today: number; total: number }>();
  for (const row of issueRows as Array<{ _id: mongoose.Types.ObjectId; today: number; total: number; anyTotal?: number }>) {
    const total = Number(row.total || 0) || Number(row.anyTotal || 0);
    issuesByStudent.set(String(row._id), { today: Number(row.today || 0), total: total > 0 ? 1 : 0 });
  }
  for (const st of issuedStudents as AnyObj[]) {
    const sid = str(st._id);
    const issuedAt = (st.idIssuedAt || st.lastDownloadedAt || null) as Date | string | null;
    const issuedKey = istDateKey(issuedAt);
    // If no timestamp, count as issued-till-date (historical) but not "today" unless date matches.
    const issuedTillDate = issuedAt ? (new Date(issuedAt as string | Date).getTime() < dateEndExclusiveNext.getTime()) : true;
    const issuedToday = issuedKey === date;
    const prev = issuesByStudent.get(sid) || { today: 0, total: 0 };
    issuesByStudent.set(sid, {
      today: Math.max(prev.today, issuedToday ? 1 : 0),
      total: Math.max(prev.total, issuedTillDate ? 1 : 0),
    });
  }

  // Dropout events affecting scope batches within the IST month.
  const dropoutRows: AnyObj[] = monthStart && monthEnd && objectIds.length
    ? await StudentMovementLog.find({
        action: "DROPPED_OUT",
        effectiveDate: { $gte: monthStart, $lt: monthEnd },
        $or: [
          { fromBatchId: { $in: objectIds } },
          { "previousBatches.batchId": { $in: objectIds } },
        ],
      }).select("studentId fromBatchId previousBatches effectiveDate createdAt").lean() as unknown as AnyObj[]
    : [];

  type DropoutEvent = { studentId: string; batchIds: string[]; dateKey: string };
  const dropoutEvents: DropoutEvent[] = [];
  const seenDropout = new Set<string>();
  for (const row of dropoutRows) {
    const sid = str(row.studentId);
    const dateKey = istDateKey(row.effectiveDate || row.createdAt);
    const affected = [
      str(row.fromBatchId),
      ...(Array.isArray(row.previousBatches) ? (row.previousBatches as AnyObj[]).map((p) => str(p?.batchId)) : []),
    ].filter((id) => batchIds.includes(id));
    const key = `${sid}|${dateKey}|${affected.sort().join(",")}`;
    if (!sid || !dateKey || !affected.length || seenDropout.has(key)) continue;
    seenDropout.add(key);
    dropoutEvents.push({ studentId: sid, batchIds: affected, dateKey });
  }

  const batchOwners = new Map<string, string[]>();
  for (const batch of allBatches) {
    if (!batch.teacherId) continue;
    const list = batchOwners.get(batch.teacherId) || [];
    list.push(batch.id);
    batchOwners.set(batch.teacherId, list);
  }

  const computeMetrics = (
    scopeBatchIds: string[],
    options?: { teacherId?: string; referralEmployeeId?: string },
  ): ReportMetrics => {
    const out = emptyMetrics();
    const uniqueStudents = new Set<string>();
    const scheduled = new Set<string>();
    for (const bid of scopeBatchIds) {
      const seats = batchStudents.get(bid) || new Set<string>();
      for (const sid of seats) uniqueStudents.add(sid);
      if (scheduledTodayIds.has(bid)) scheduled.add(bid);
    }
    out.listedStudents = uniqueStudents.size;

    const presentInWeek = new Set<string>();
    for (const bid of scopeBatchIds) {
      for (const sid of weekPresent.get(bid) || []) presentInWeek.add(sid);
    }
    out.totalPresent = [...presentInWeek].filter((sid) => uniqueStudents.has(sid)).length;

    for (const bid of scheduled) {
      out.todayListedSeats += (batchStudents.get(bid) || new Set<string>()).size;
      out.todayPresent += Math.min(
        (batchStudents.get(bid) || new Set<string>()).size,
        (todayPresent.get(bid) || new Set<string>()).size,
      );
    }

    for (const sid of uniqueStudents) {
      const issue = issuesByStudent.get(sid);
      if (issue) {
        out.idCardIssuedToday += issue.today;
        out.idCardIssuedTotal += issue.total;
      }
      const student = studentById.get(sid);
      if (!student) continue;
      const key = admissionKeyOf(student);
      if (key === date) out.admissionToday += 1;
      if (key.slice(0, 7) === monthKey) out.admissionMonth += 1;
      if (hasReferral(student)) {
        const empMatch = !options?.referralEmployeeId
          || str(student.marketingEmployeeId) === options.referralEmployeeId;
        if (empMatch) {
          if (key === date) out.referralToday += 1;
          if (key.slice(0, 7) === monthKey) out.referralMonth += 1;
        }
      }
    }

    for (const event of dropoutEvents) {
      if (!event.batchIds.some((bid) => scopeBatchIds.includes(bid))) continue;
      if (options?.teacherId && !event.batchIds.some((bid) => (batchOwners.get(options.teacherId!) || []).includes(bid))) continue;
      if (event.dateKey === date) out.dropoutToday += 1;
      if (event.dateKey.slice(0, 7) === monthKey) out.dropoutMonth += 1;
    }
    return out;
  };

  for (const batch of allBatches) {
    const seats = batchStudents.get(batch.id) || new Set<string>();
    const weekSet = weekPresent.get(batch.id) || new Set<string>();
    const todaySet = todayPresent.get(batch.id) || new Set<string>();
    const markedToday = attendanceRows.some((r) => str(r.batchId) === batch.id && str(r.date) === date);
    const scheduledOrMarkedToday = batch.scheduledToday || markedToday;
    batch.listedStudents = seats.size;
    batch.totalPresent = [...weekSet].filter((sid) => seats.has(sid)).length;
    batch.todayListedSeats = scheduledOrMarkedToday ? seats.size : 0;
    batch.todayPresent = scheduledOrMarkedToday ? Math.min(seats.size, todaySet.size) : 0;
    const own = computeMetrics([batch.id]);
    batch.idCardIssuedToday = own.idCardIssuedToday;
    batch.idCardIssuedTotal = own.idCardIssuedTotal;
    batch.dropoutToday = own.dropoutToday;
    batch.dropoutMonth = own.dropoutMonth;
    batch.admissionToday = own.admissionToday;
    batch.admissionMonth = own.admissionMonth;
    batch.referralToday = own.referralToday;
    batch.referralMonth = own.referralMonth;
    batch.attendanceStatus = !attendanceMarked.has(batch.id)
      ? "NOT_MARKED"
      : seats.size > 0 && Math.min(seats.size, todaySet.size) >= seats.size ? "COMPLETE" : "PARTIAL";
  }

  // Teacher-wise rows cover every teacher with batches in scope.
  const teacherIds = [...new Set(allBatches.filter((b) => b.teacherId).map((b) => b.teacherId))];
  const teachers: TeacherAttendanceRow[] = teacherIds.map((tid) => {
    const emp = employeeById.get(tid);
    const ownBatches = allBatches.filter((b) => b.teacherId === tid);
    const ownScheduledToday = ownBatches.filter((b) => b.scheduledToday);
    const ids = ownBatches.map((b) => b.id);
    const categories = {} as Record<ReportCategory, ReportMetrics>;
    for (const cat of REPORT_CATEGORIES) {
      categories[cat] = computeMetrics(ids.filter((id) => allBatches.find((b) => b.id === id)?.category === cat), {
        teacherId: tid,
        referralEmployeeId: tid,
      });
    }
    return {
      employeeId: tid,
      name: str(emp?.fullName) || str(ownBatches[0]?.teacherName) || "Unassigned Faculty",
      department: str(emp?.department),
      designation: str(emp?.designation),
      metrics: computeMetrics(ids, { teacherId: tid, referralEmployeeId: tid }),
      categories,
      // Show today's scheduled batches first for the drawer; keep others available via scope.
      batches: ownScheduledToday.length ? ownScheduledToday : ownBatches,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  // Day total includes all in-scope batches; today's present denominator is limited
  // to batches scheduled/marked today inside computeMetrics.
  const dayBatchIds = allBatches.map((b) => b.id);
  const dayTotal = computeMetrics(dayBatchIds);
  // Override Day Total listed/admissions/referrals/id/dropout to be truly global for
  // the institute (deduped) so it matches admin expectations (all courses/categories).
  const allStudents = [...studentById.values()].filter((row) => String(row.status || "").toUpperCase() !== "ARCHIVED" && row.archived !== true);
  const allStudentIds = new Set(allStudents.map((s) => str(s._id)));
  dayTotal.listedStudents = allStudentIds.size;
  // recompute admission/referral/id card across all listed students regardless of scheduled batch
  dayTotal.admissionToday = 0; dayTotal.admissionMonth = 0; dayTotal.referralToday = 0; dayTotal.referralMonth = 0;
  dayTotal.idCardIssuedToday = 0; dayTotal.idCardIssuedTotal = 0;
  for (const sid of allStudentIds) {
    const st = studentById.get(sid);
    if (!st) continue;
    const key = admissionKeyOf(st);
    if (key === date) dayTotal.admissionToday += 1;
    // admissionMonth here means total students in category/institute as per master-fix prompt context.
    dayTotal.admissionMonth += 1;
    if (hasReferral(st)) {
      if (key === date) dayTotal.referralToday += 1;
      if (key.slice(0, 7) === monthKey) dayTotal.referralMonth += 1;
    }
    const issue = issuesByStudent.get(sid);
    if (issue) { dayTotal.idCardIssuedToday += issue.today; dayTotal.idCardIssuedTotal += issue.total; }
  }
  // Dropout day total = deduped across scope events by student+date already in dropoutEvents; count those in month/day.
  const dayDropStudents = new Set<string>();
  const monthDropStudents = new Set<string>();
  for (const ev of dropoutEvents) {
    if (ev.dateKey === date) dayDropStudents.add(ev.studentId);
    if (ev.dateKey.slice(0,7) === monthKey) monthDropStudents.add(ev.studentId);
  }
  dayTotal.dropoutToday = dayDropStudents.size;
  dayTotal.dropoutMonth = monthDropStudents.size;

  const categories = {} as Record<ReportCategory, ReportMetrics>;
  for (const cat of REPORT_CATEGORIES) {
    categories[cat] = computeMetrics(dayBatchIds.filter((id) => allBatches.find((b) => b.id === id)?.category === cat));
    // Category totals should represent totals in that category (all batches in category), which computeMetrics already does.
  }

  const scopeEmployee = input.user.employeeId && mongoose.isValidObjectId(input.user.employeeId)
    ? employeeById.get(input.user.employeeId)
    : undefined;

  return {
    ok: true,
    date,
    dateLabel: labelDate(date),
    weekStart,
    weekEnd,
    monthKey,
    monthBanner: monthBannerOf(date),
    today,
    scope: {
      viewAll,
      employeeId: str(input.user.employeeId),
      employeeName: str(scopeEmployee?.fullName),
    },
    seriesBounds: SERIES_BOUNDS,
    categoryLabels: CATEGORY_LABELS,
    dayTotal,
    categories,
    teachers,
    batches: allBatches,
  };
}
