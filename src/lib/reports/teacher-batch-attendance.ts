import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { isIstDateKey, todayIstDate } from "@/lib/ist-date";
import { weekdayNameOfIstDate } from "@/lib/batches/membership";
import {
  CATEGORY_LABELS,
  SERIES_BOUNDS,
  loadDailyStudentSummary,
  type ReportCategory,
} from "@/lib/reports/daily-student-report";
import type { EmployeeScope } from "@/lib/employee/day-batches";
import StudentAttendance from "@/models/StudentAttendance";

/**
 * Admin "Teacher Batch & Attendance Register".
 *
 * STRICTLY READ-ONLY. Reuses the exact same batched, IST-boundary queries as
 * the Daily Student Report so category classification, teacher attribution,
 * scheduled-day logic and series bounds can never drift between the two views.
 * No document is created, updated or deleted here.
 */

export type RegisterCategoryFilter = "ALL" | ReportCategory;
export const REGISTER_CATEGORY_FILTERS: RegisterCategoryFilter[] = ["ALL", "DIPLOMA", "CODING", "SCHOOL"];

export type RegisterStatus = "NOT_MARKED" | "PARTIAL" | "COMPLETE";

export type RegisterRow = {
  batchId: string;
  code: string;
  name: string;
  category: ReportCategory;
  categoryLabel: string;
  series: string[];
  course: string;
  timeSlot: string;
  startMinutes: number;
  room: string;
  teacherId: string;
  teacherName: string;
  scheduledToday: boolean;
  listedStudents: number;
  present: number;
  absent: number;
  leave: number;
  late: number;
  unmarked: number;
  attendanceStatus: RegisterStatus;
  markedByName: string;
  subject: string;
  sessionNote: string;
};

export type RegisterTotals = {
  batches: number;
  markedSheets: number;
  listedSeats: number;
  present: number;
  absent: number;
  leave: number;
  late: number;
  unmarked: number;
};

export type TeacherRegisterGroup = {
  employeeId: string;
  name: string;
  department: string;
  designation: string;
  rows: RegisterRow[];
  totals: RegisterTotals;
};

export type TeacherBatchAttendanceRegister = {
  ok: true;
  date: string;
  dateLabel: string;
  weekday: string;
  filters: { teacherId: string; category: RegisterCategoryFilter };
  categoryLabels: Record<ReportCategory, string>;
  seriesBounds: Record<ReportCategory, string>;
  teachers: TeacherRegisterGroup[];
  rows: RegisterRow[];
  totals: RegisterTotals;
};

function emptyTotals(): RegisterTotals {
  return {
    batches: 0,
    markedSheets: 0,
    listedSeats: 0,
    present: 0,
    absent: 0,
    leave: 0,
    late: 0,
    unmarked: 0,
  };
}

function addTotals(target: RegisterTotals, row: RegisterRow): void {
  target.batches += 1;
  if (row.attendanceStatus !== "NOT_MARKED") target.markedSheets += 1;
  target.listedSeats += row.listedStudents;
  target.present += row.present;
  target.absent += row.absent;
  target.leave += row.leave;
  target.late += row.late;
  target.unmarked += row.unmarked;
}

export async function loadTeacherBatchAttendanceRegister(input: {
  date?: string | null;
  teacherId?: string | null;
  category?: string | null;
  user: EmployeeScope;
}): Promise<TeacherBatchAttendanceRegister> {
  const date = (input.date || "").trim() || todayIstDate();
  if (!isIstDateKey(date)) throw new Error("Invalid IST date. Expected YYYY-MM-DD.");
  const teacherId = (input.teacherId || "all").trim().toLowerCase() === "all"
    ? "all"
    : (input.teacherId || "").trim();
  const rawCategory = String(input.category || "ALL").trim().toUpperCase();
  const category: RegisterCategoryFilter = REGISTER_CATEGORY_FILTERS.includes(rawCategory as RegisterCategoryFilter)
    ? (rawCategory as RegisterCategoryFilter)
    : "ALL";

  await connectToDatabase();
  const summary = await loadDailyStudentSummary({ date, user: input.user });
  const batchIds = summary.batches.map((b) => b.id);
  const objectIds = batchIds
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  const attendanceDocs = objectIds.length
    ? await StudentAttendance.find({ batchId: { $in: objectIds }, date })
        .select("batchId date records subject sessionNote markedByName")
        .lean()
    : [];

  type StatusCounts = { present: number; absent: number; leave: number; late: number; total: number; markedByName: string; subject: string; sessionNote: string };
  const countsByBatch = new Map<string, StatusCounts>();
  for (const doc of attendanceDocs) {
    const bid = String(doc.batchId || "");
    if (!bid) continue;
    const counts: StatusCounts = countsByBatch.get(bid) || {
      present: 0, absent: 0, leave: 0, late: 0, total: 0,
      markedByName: "", subject: "", sessionNote: "",
    };
    for (const record of Array.isArray(doc.records) ? doc.records : []) {
      const status = String(record.status || "").trim().toUpperCase();
      counts.total += 1;
      if (status === "PRESENT") counts.present += 1;
      else if (status === "ABSENT") counts.absent += 1;
      else if (status === "LEAVE") counts.leave += 1;
      else if (status === "LATE") counts.late += 1;
    }
    counts.markedByName = String(doc.markedByName || "");
    counts.subject = String(doc.subject || "");
    counts.sessionNote = String(doc.sessionNote || "");
    countsByBatch.set(bid, counts);
  }

  const rows: RegisterRow[] = [];
  for (const batch of summary.batches) {
    if (category !== "ALL" && batch.category !== category) continue;
    if (teacherId !== "all" && batch.teacherId !== teacherId) continue;

    const counts = countsByBatch.get(batch.id);
    const listed = Math.max(0, Number(batch.listedStudents || 0));
    const present = Number(counts?.present || 0);
    const absent = Number(counts?.absent || 0);
    const leave = Number(counts?.leave || 0);
    const late = Number(counts?.late || 0);
    const recorded = Number(counts?.total || 0);
    const marked = Boolean(counts);
    const unmarked = Math.max(0, listed - recorded);
    const attendanceStatus: RegisterStatus = !marked
      ? "NOT_MARKED"
      : recorded >= listed
        ? "COMPLETE"
        : "PARTIAL";

    rows.push({
      batchId: batch.id,
      code: batch.code,
      name: batch.name,
      category: batch.category,
      categoryLabel: CATEGORY_LABELS[batch.category],
      series: batch.series,
      course: batch.courseName || batch.courseCode || "—",
      timeSlot: batch.timeSlot || "Not scheduled today",
      startMinutes: Number(batch.startMinutes || 24 * 60),
      room: batch.room || "—",
      teacherId: batch.teacherId,
      teacherName: batch.teacherName || "Unassigned Faculty",
      scheduledToday: batch.scheduledToday,
      listedStudents: listed,
      present,
      absent,
      leave,
      late,
      unmarked,
      attendanceStatus,
      markedByName: counts?.markedByName || "",
      subject: counts?.subject || "",
      sessionNote: counts?.sessionNote || "",
    });
  }

  rows.sort((a, b) =>
    a.startMinutes - b.startMinutes
    || a.code.localeCompare(b.code)
    || a.name.localeCompare(b.name)
  );

  const teacherMeta = new Map<string, { name: string; department: string; designation: string }>();
  for (const teacher of summary.teachers) {
    teacherMeta.set(teacher.employeeId, {
      name: teacher.name,
      department: teacher.department,
      designation: teacher.designation,
    });
  }

  const grouped = new Map<string, RegisterRow[]>();
  for (const row of rows) {
    const key = row.teacherId || "UNASSIGNED";
    const list = grouped.get(key) || [];
    list.push(row);
    grouped.set(key, list);
  }
  // When a specific teacher is selected, always show their card even with zero rows.
  if (teacherId !== "all" && !grouped.has(teacherId)) {
    grouped.set(teacherId, []);
  }

  const teachers: TeacherRegisterGroup[] = [...grouped.entries()]
    .map(([employeeId, teacherRows]) => {
      const meta = teacherMeta.get(employeeId);
      const totals = emptyTotals();
      for (const row of teacherRows) addTotals(totals, row);
      return {
        employeeId,
        name: meta?.name || teacherRows[0]?.teacherName || (employeeId === "UNASSIGNED" ? "Unassigned Faculty" : "Selected Teacher"),
        department: meta?.department || "",
        designation: meta?.designation || "",
        rows: teacherRows,
        totals,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const totals = emptyTotals();
  for (const row of rows) addTotals(totals, row);

  return {
    ok: true,
    date,
    dateLabel: `${date.slice(8, 10)}-${date.slice(5, 7)}-${date.slice(0, 4)}`,
    weekday: weekdayNameOfIstDate(date),
    filters: { teacherId, category },
    categoryLabels: CATEGORY_LABELS,
    seriesBounds: SERIES_BOUNDS,
    teachers,
    rows,
    totals,
  };
}
