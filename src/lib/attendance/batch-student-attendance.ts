import "server-only";

import mongoose from "mongoose";
import { batchMembershipFilter, type BatchLike } from "@/lib/academics/student-batches";
import { canEmployeeAccessBatch, type EmployeeScope } from "@/lib/employee/day-batches";
import { hasAnyPermission, hasPermission } from "@/lib/rbac";
import Batch from "@/models/Batch";
import Employee from "@/models/Employee";
import Student from "@/models/Student";
import StudentAttendance from "@/models/StudentAttendance";
import { todayIstDate } from "@/lib/ist-date";

/**
 * Unified batch-student attendance service (read + save).
 *
 * DATA-SAFETY / BEHAVIOR CONTRACT:
 * - READ/WRITE ONLY StudentAttendance documents. Never touches Student, Batch,
 *   BatchSlotLock, Fee*, Employee, AuditLog, etc.
 * - No deleteMany/drop/syncIndexes/reseed. Upsert is per (batchId,date,subject).
 * - Student.ts is strict: "throw" — this module never writes to Student.
 * - Existing records remain readable even when optional fields are missing.
 */

export type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "LEAVE";
export const ATTENDANCE_STATUSES: AttendanceStatus[] = ["PRESENT", "ABSENT", "LATE", "LEAVE"];

export type AttendanceRow = {
  studentId: string;
  stCode: string;
  name: string;
  mobile: string;
  status: AttendanceStatus;
  remark: string;
};

export type AttendanceActor = EmployeeScope & {
  name?: string;
  email?: string;
};

export type SaveAttendanceInput = {
  batchId: string;
  date: string;
  subject?: string;
  sessionNote?: string;
  records: Array<{ studentId?: unknown; status?: unknown; remark?: unknown }>;
};

export class AttendanceError extends Error {
  status: number;
  code: string;
  detail?: string;
  constructor(status: number, code: string, message: string, detail?: string) {
    super(message);
    this.name = "AttendanceError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export function asAttendanceError(error: unknown): AttendanceError | null {
  if (error instanceof AttendanceError) return error;
  const message = error instanceof Error ? error.message : "";
  if (message === "UNAUTHENTICATED") return new AttendanceError(401, "UNAUTHENTICATED", "Authentication required.");
  if (message === "FORBIDDEN") return new AttendanceError(403, "FORBIDDEN", "Permission denied.");
  return null;
}

export function mongoErrorDetail(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const err = error as { code?: unknown; name?: unknown; message?: unknown; keyPattern?: unknown; keyValue?: unknown; errors?: unknown };
  if (err.code === 11000) {
    const keys = err.keyPattern && typeof err.keyPattern === "object" ? Object.keys(err.keyPattern as object).join(",") : "unknown";
    return `Duplicate attendance key (E11000) on [${keys}].`;
  }
  if (String(err.name || "") === "ValidationError") {
    const fields = err.errors && typeof err.errors === "object" ? Object.keys(err.errors as object).join(", ") : "unknown";
    return `Attendance validation failed for: ${fields}.`;
  }
  if (String(err.name || "") === "CastError") return `Invalid attendance field value (${String(err.message || "")}).`;
  return "";
}

/** Safe ID extraction for ObjectId/string/populated-doc refs. Never returns "[object Object]". */
export function extractIdString(value: unknown): string {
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
      const nested = extractIdString(obj._id);
      if (nested) return nested;
    }
    if (obj.id !== undefined && obj.id !== value) {
      const nested = extractIdString(obj.id);
      if (nested) return nested;
    }
    const str = typeof obj.toString === "function" ? obj.toString() : "";
    return str && str !== "[object Object]" ? str.trim() : "";
  }
  return "";
}

export function normalizeAttendanceStatus(value: unknown): AttendanceStatus | null {
  const raw = String(value ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (!raw) return null;
  if (raw === "PRESENT" || raw === "P") return "PRESENT";
  if (raw === "ABSENT" || raw === "A") return "ABSENT";
  if (raw === "LATE" || raw === "L") return "LATE";
  if (raw === "LEAVE" || raw === "ON_LEAVE" || raw === "ONLEAVE") return "LEAVE";
  return null;
}

export function isValidIstDate(value: unknown): value is string {
  const text = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return false;
  // Round-trip guard catches impossible dates like 2026-02-31.
  const ist = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return ist === text;
}

export function batchIsMarkable(batch: Record<string, unknown>): boolean {
  const status = String(batch.status ?? "").trim().toUpperCase();
  const active = batch.active;
  if (active === false) return false;
  // Draft/Planned/Active are markable. Only terminal states are blocked.
  if (status === "CANCELLED" || status === "DELETED" || status === "ARCHIVED") return false;
  return true;
}

export function canManageBatchAttendance(user: EmployeeScope): boolean {
  return hasAnyPermission(user as never, ["courses.manage", "attendance.manage_all", "batches.manage_all"]);
}

export function canMarkBatchAttendance(user: EmployeeScope): boolean {
  return canManageBatchAttendance(user) || hasPermission(user as never, "batches.attendance");
}

export async function resolveEmployeeActor(user: AttendanceActor): Promise<{ employeeId: string; name: string; employeeCode: string }> {
  const directId = extractIdString(user.employeeId);
  const code = String(user.employeeCode || "").trim().toUpperCase();
  const email = String(user.email || "").trim().toLowerCase();
  const ors: Record<string, unknown>[] = [];
  if (directId && mongoose.isValidObjectId(directId)) ors.push({ _id: directId });
  if (code) ors.push({ employeeId: code });
  if (email) ors.push({ personalEmail: email }, { "portalAccess.loginEmail": email });
  let emp: Record<string, unknown> | null = null;
  if (ors.length) {
    emp = await Employee.findOne({ $or: ors, isDeleted: { $ne: true } }).select("_id employeeId fullName").lean() as Record<string, unknown> | null;
  }
  return {
    employeeId: extractIdString(emp?._id) || (mongoose.isValidObjectId(directId) ? directId : ""),
    employeeCode: String(emp?.employeeId || code || "").trim().toUpperCase(),
    name: String(emp?.fullName || user.name || user.email || "").trim() || "Employee",
  };
}

export type AccessibleBatchResult = {
  batch: Record<string, unknown>;
  actor: { employeeId: string; name: string; employeeCode: string };
};

export async function loadAccessibleBatchForAttendance(input: {
  batchId: string;
  user: AttendanceActor;
  requireMarkPermission?: boolean;
}): Promise<AccessibleBatchResult> {
  const id = String(input.batchId || "").trim();
  if (!mongoose.isValidObjectId(id)) {
    throw new AttendanceError(400, "INVALID_BATCH_ID", "Invalid batch id.");
  }
  const batch = await Batch.findById(id)
    .select("_id code batchCode name facultyId facultyIds facultyName createdByEmployeeId createdByUserId schedule status active")
    .lean() as Record<string, unknown> | null;
  if (!batch) throw new AttendanceError(404, "BATCH_NOT_FOUND", "Batch not found.");

  if (!batchIsMarkable(batch)) {
    throw new AttendanceError(409, "BATCH_NOT_MARKABLE", `Attendance cannot be marked for a ${String(batch.status || "inactive").toLowerCase()} batch.`);
  }

  const actor = await resolveEmployeeActor(input.user);
  const scopeUser: EmployeeScope = {
    ...input.user,
    employeeId: actor.employeeId || extractIdString(input.user.employeeId),
    employeeCode: actor.employeeCode || String(input.user.employeeCode || "").trim().toUpperCase(),
    name: actor.name || input.user.name,
  };

  const allowed = canEmployeeAccessBatch(scopeUser, batch);
  if (!allowed) {
    throw new AttendanceError(403, "BATCH_ACCESS_DENIED", "You do not have access to mark attendance for this batch.");
  }
  if (input.requireMarkPermission !== false && !canMarkBatchAttendance(scopeUser)) {
    throw new AttendanceError(403, "MISSING_PERMISSION", "Permission denied. Missing batches.attendance.");
  }
  return { batch, actor };
}

export function batchStudentFilter(batch: Record<string, unknown>): Record<string, unknown> {
  return batchMembershipFilter(batch as unknown as BatchLike);
}

export async function listBatchAttendanceRows(input: {
  batch: Record<string, unknown>;
  date: string;
}): Promise<{ rows: AttendanceRow[]; saved: boolean; markedByName: string; subject: string; sessionNote: string }> {
  const date = String(input.date || "").trim();
  if (!isValidIstDate(date)) throw new AttendanceError(400, "INVALID_DATE", "A valid IST date (YYYY-MM-DD) is required.");

  const batchId = extractIdString(input.batch._id);
  const filter = batchStudentFilter(input.batch);
  const [students, existing] = await Promise.all([
    Student.find(filter)
      .select("_id stCode fullName studentName primaryPhone mobileNumber studentMobile")
      .sort({ fullName: 1, studentName: 1, stCode: 1 })
      .limit(2000)
      .lean() as Promise<Array<Record<string, unknown>>>,
    StudentAttendance.findOne({ batchId, date, subject: "" })
      .select("records markedByName subject sessionNote")
      .lean() as Promise<Record<string, unknown> | null>,
  ]);

  const byId = new Map<string, { status: AttendanceStatus; remark: string }>();
  for (const rec of (Array.isArray(existing?.records) ? existing!.records : []) as Array<Record<string, unknown>>) {
    const sid = extractIdString(rec.studentId);
    const status = normalizeAttendanceStatus(rec.status) || "PRESENT";
    if (sid) byId.set(sid, { status, remark: String(rec.remark || "") });
  }

  const rows: AttendanceRow[] = students.map((s) => {
    const sid = extractIdString(s._id);
    const prev = byId.get(sid);
    return {
      studentId: sid,
      stCode: String(s.stCode || "").trim(),
      name: String(s.fullName || s.studentName || "").trim(),
      mobile: String(s.primaryPhone || s.mobileNumber || s.studentMobile || "").trim(),
      status: prev?.status || "PRESENT",
      remark: prev?.remark || "",
    };
  });

  return {
    rows,
    saved: Boolean(existing),
    markedByName: String(existing?.markedByName || "").trim(),
    subject: String(existing?.subject || "").trim(),
    sessionNote: String(existing?.sessionNote || "").trim(),
  };
}

export async function saveBatchAttendance(input: {
  user: AttendanceActor;
  payload: SaveAttendanceInput;
}): Promise<{ ok: true; saved: number; id: string; markedByName: string; date: string; batchId: string }> {
  const date = String(input.payload.date || "").trim();
  if (!isValidIstDate(date)) throw new AttendanceError(400, "INVALID_DATE", "A valid IST date (YYYY-MM-DD) is required.");
  const subject = String(input.payload.subject || "").trim().slice(0, 160);
  const sessionNote = String(input.payload.sessionNote || "").trim().slice(0, 500);

  const { batch, actor } = await loadAccessibleBatchForAttendance({
    batchId: input.payload.batchId,
    user: input.user,
    requireMarkPermission: true,
  });

  const batchId = extractIdString(batch._id);
  const allowedStudents = await Student.find(batchStudentFilter(batch))
    .select("_id")
    .limit(5000)
    .lean() as Array<Record<string, unknown>>;
  const allowed = new Set(allowedStudents.map((s) => extractIdString(s._id)).filter(Boolean));

  if (allowed.size === 0) {
    throw new AttendanceError(400, "NO_BATCH_STUDENTS", "No active students are enrolled in this batch.");
  }

  const incoming = Array.isArray(input.payload.records) ? input.payload.records : [];
  const seen = new Set<string>();
  const invalidIds: string[] = [];
  const invalidStatuses: string[] = [];
  const records: Array<{ studentId: mongoose.Types.ObjectId; status: AttendanceStatus; remark: string }> = [];

  for (const row of incoming) {
    const sid = extractIdString(row?.studentId);
    if (!sid || !mongoose.isValidObjectId(sid)) continue;
    if (seen.has(sid)) continue;
    seen.add(sid);
    if (!allowed.has(sid)) {
      invalidIds.push(sid);
      continue;
    }
    const status = normalizeAttendanceStatus(row?.status);
    if (!status) {
      invalidStatuses.push(sid);
      continue;
    }
    records.push({
      studentId: new mongoose.Types.ObjectId(sid),
      status,
      remark: String(row?.remark ?? "").trim().slice(0, 300),
    });
  }

  if (invalidIds.length) {
    throw new AttendanceError(400, "INVALID_STUDENT", "Some selected students do not belong to this batch.", `invalidStudentIds=${invalidIds.slice(0, 5).join(",")}`);
  }
  if (invalidStatuses.length) {
    throw new AttendanceError(400, "INVALID_STATUS", "Each attendance row must have a valid status (Present, Absent, Late, Leave).");
  }
  if (records.length === 0) {
    throw new AttendanceError(400, "EMPTY_ATTENDANCE", "Select attendance status for at least one student before saving.");
  }

  const markedByUserId = mongoose.isValidObjectId(String(input.user.id || "")) ? new mongoose.Types.ObjectId(String(input.user.id)) : undefined;
  const markedByEmployeeId = mongoose.isValidObjectId(actor.employeeId) ? new mongoose.Types.ObjectId(actor.employeeId) : undefined;

  // NOTE: We intentionally do NOT write StudentAttendance.dateIST/date/monthKey/markedBy*
  // into $set here if they are not in schema? They ARE in current schema (additive).
  // We also keep writes compatible with the existing unique index (batchId,date,subject).
  const setPayload: Record<string, unknown> = {
    batchCode: String(batch.code || batch.batchCode || "").trim().toUpperCase(),
    batchName: String(batch.name || "").trim(),
    date,
    dateIST: date,
    monthKey: date.slice(0, 7),
    subject,
    sessionNote,
    records,
    updatedBy: markedByUserId,
    markedByUserId,
    markedByName: actor.name,
  };
  if (markedByEmployeeId) setPayload.markedByEmployeeId = markedByEmployeeId;

  // Legacy safety: an older collection can hold a unique index on
  // (studentId, date, subject) where date allows one batch-level doc per day.
  // New inserts store the batch id in `studentId` so every batch stays unique
  // without changing any existing document or dropping the live index.
  const insertOnly: Record<string, unknown> = {
    createdBy: markedByUserId,
    studentId: new mongoose.Types.ObjectId(batchId),
  };
  const exactFilter = { batchId, date, subject };

  let doc: Record<string, unknown> | null = null;
  // A legacy doc may store subject as missing/null instead of "".
  if (!subject) {
    const legacy = await StudentAttendance.findOne({
      batchId,
      date,
      $or: [{ subject: "" }, { subject: { $exists: false } }, { subject: null }],
    })
      .select("_id")
      .lean() as Record<string, unknown> | null;
    if (legacy?._id) {
      doc = await StudentAttendance.findByIdAndUpdate(
        legacy._id,
        { $set: setPayload },
        { new: true, runValidators: true }
      ).lean() as Record<string, unknown> | null;
    }
  }

  if (!doc) {
    try {
      doc = await StudentAttendance.findOneAndUpdate(
        exactFilter,
        { $set: setPayload, $setOnInsert: insertOnly },
        { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
      ).lean() as Record<string, unknown> | null;
    } catch (error) {
      const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
      if (code !== 11000) throw error;
      // Concurrent save raced the upsert: update the doc that now exists.
      doc = await StudentAttendance.findOneAndUpdate(
        exactFilter,
        { $set: setPayload },
        { new: true, runValidators: true }
      ).lean() as Record<string, unknown> | null;
      if (!doc) throw error;
    }
  }

  return {
    ok: true,
    saved: records.length,
    id: extractIdString(doc?._id),
    markedByName: actor.name,
    date,
    batchId,
  };
}

export function safeAttendanceDate(input: unknown): string {
  const value = String(input ?? "").trim();
  if (isValidIstDate(value)) return value;
  return todayIstDate();
}
