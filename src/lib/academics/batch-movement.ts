import mongoose from "mongoose";
import AuditLog from "@/models/AuditLog";
import Batch from "@/models/Batch";
import Enrollment from "@/models/Enrollment";
import Student from "@/models/Student";
import StudentAttendance from "@/models/StudentAttendance";
import StudentMovementLog from "@/models/StudentMovementLog";
import {
  batchOptionFacultyDisplay,
  batchOptionSchedule,
  batchOptionSeries,
  batchOptionTimingSummary,
} from "@/lib/academics/batch-option";

/**
 * Batch movement helpers.
 *
 * These functions only ever change batch membership + student status. Fees,
 * payments, receipts, attendance rows, enrollments and prior movement logs are
 * never deleted or rewritten. Every action appends an immutable snapshot to
 * `StudentMovementLog` so the Batch Sheet and the student profile can show the
 * `From → To` route (faculty, series, timing, attendance footprint).
 */

export type MovementActor = { id: string; name?: string; role?: string };

export type BatchSnapshot = {
  batchId: string;
  batchCode: string;
  name: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  series: string[];
  faculty: Array<{ employeeId: string; name: string }>;
  schedules: Array<Record<string, unknown>>;
  status: string;
  timingSummary: string;
  facultyDisplay: string;
};

export type AttendanceFootprint = {
  batchCode: string;
  total: number;
  present: number;
  absent: number;
  leave: number;
  percentage: number;
};

export class MovementError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "MOVEMENT_FAILED") {
    super(message);
    this.name = "MovementError";
    this.status = status;
    this.code = code;
  }
}

type AnyObj = Record<string, unknown>;

export function batchStatusCode(batch: AnyObj): string {
  return String(batch.status || "").trim().toUpperCase();
}

/** Only planned/active batches can receive or lose students through movement. */
export function isReceivableBatch(batch: AnyObj): boolean {
  if (batch.active === false) return false;
  const status = batchStatusCode(batch);
  return status === "PLANNED" || status === "ACTIVE";
}

export function batchSnapshot(batch: AnyObj): BatchSnapshot {
  const schedule = batchOptionSchedule(batch as never).map((slot) => ({ ...slot }));
  const faculty: Array<{ employeeId: string; name: string }> = [];
  const pushFaculty = (employeeId: unknown, name: unknown) => {
    const cleanName = String(name ?? "").trim();
    const cleanId = String(employeeId ?? "").trim();
    if (!cleanName) return;
    if (faculty.some((entry) => entry.name.toLowerCase() === cleanName.toLowerCase())) return;
    faculty.push({ employeeId: cleanId, name: cleanName });
  };
  pushFaculty(batch.facultyId, batch.facultyName);
  for (const slot of schedule) {
    pushFaculty((slot as AnyObj).facultyId, (slot as AnyObj).facultyName);
  }

  return {
    batchId: String(batch._id ?? ""),
    batchCode: String(batch.code || batch.batchCode || "").trim().toUpperCase(),
    name: String(batch.name || "").trim(),
    courseId: String(batch.courseId ?? ""),
    courseCode: String(batch.courseCode || "").trim().toUpperCase(),
    courseName: String(batch.courseName || "").trim(),
    series: batchOptionSeries(batch as never),
    faculty,
    schedules: schedule as Array<Record<string, unknown>>,
    status: batchStatusCode(batch),
    timingSummary: batchOptionTimingSummary(batch as never),
    facultyDisplay: batchOptionFacultyDisplay(batch as never),
  };
}

/** Stored membership of a student (single-batch rule). */
export function currentBatchIdOf(student: AnyObj): string {
  const direct = String(student.batchId ?? "").trim();
  if (mongoose.isValidObjectId(direct)) return direct;
  const list = Array.isArray(student.batchIds) ? (student.batchIds as unknown[]).map(String) : [];
  return list.find((id) => mongoose.isValidObjectId(id)) || "";
}

/** Resolve the student's current batch, including legacy code-only links. */
export async function resolveCurrentBatch(student: AnyObj): Promise<AnyObj | null> {
  const id = currentBatchIdOf(student);
  if (id) {
    const byId = await Batch.findById(id).lean() as AnyObj | null;
    if (byId) return byId;
  }
  const code = String(student.batchCode || "").trim().toUpperCase();
  if (!code) return null;
  const byCode = await Batch.findOne({
    $or: [{ code }, { batchCode: code }],
  }).lean() as AnyObj | null;
  return byCode;
}

/**
 * Attendance footprint for one batch and a set of students. One query per
 * batch, no N+1. Attendance rows are read-only here.
 */
export async function attendanceFootprints(
  batch: AnyObj,
  studentIds: string[],
): Promise<Map<string, AttendanceFootprint>> {
  const out = new Map<string, AttendanceFootprint>();
  const ids = [...new Set(studentIds.map((id) => String(id || "").trim()).filter((id) => mongoose.isValidObjectId(id)))];
  if (!ids.length) return out;

  const batchId = String(batch._id ?? "");
  const batchCode = String(batch.code || batch.batchCode || "").trim().toUpperCase();
  const rows = await StudentAttendance.find({
    ...(mongoose.isValidObjectId(batchId) ? { batchId } : {}),
    "records.studentId": { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) },
  })
    .select("batchCode records")
    .lean()
    .catch(() => []);

  const wanted = new Set(ids);
  for (const row of rows as AnyObj[]) {
    const records = Array.isArray(row.records) ? (row.records as AnyObj[]) : [];
    for (const record of records) {
      const sid = String(record.studentId ?? "");
      if (!wanted.has(sid)) continue;
      const footprint = out.get(sid) ?? { batchCode, total: 0, present: 0, absent: 0, leave: 0, percentage: 0 };
      const status = String(record.status || "").trim().toUpperCase();
      footprint.total += 1;
      if (status === "PRESENT" || status === "LATE") footprint.present += 1;
      else if (status === "ABSENT") footprint.absent += 1;
      else if (status === "LEAVE") footprint.leave += 1;
      footprint.percentage = footprint.total ? Math.round((footprint.present / footprint.total) * 100) : 0;
      out.set(sid, footprint);
    }
  }
  return out;
}

/** Strict capacity check: only the exact single-batch ObjectId link counts. */
export async function batchSeatCount(batch: AnyObj): Promise<number> {
  const batchId = String(batch._id ?? "");
  if (!mongoose.isValidObjectId(batchId)) return 0;
  return Student.countDocuments({ batchId: new mongoose.Types.ObjectId(batchId) });
}

async function assertReceivable(batch: AnyObj | null): Promise<AnyObj> {
  if (!batch) throw new MovementError("Target batch was not found.", 404, "BATCH_NOT_FOUND");
  if (!isReceivableBatch(batch)) {
    throw new MovementError("Only Planned or Active batches can receive students.", 409, "BATCH_NOT_OPEN");
  }
  return batch;
}

async function writeAudit(actor: MovementActor, action: string, student: AnyObj, summary: string, details: AnyObj) {
  await AuditLog.create({
    actorId: mongoose.isValidObjectId(actor.id) ? new mongoose.Types.ObjectId(actor.id) : undefined,
    actorName: String(actor.name || ""),
    actorRole: String(actor.role || ""),
    action,
    entityType: "StudentMovement",
    entityId: String(student._id ?? ""),
    summary,
    previousValues: details.previousValues ?? null,
    newValues: details.newValues ?? null,
    reason: String(details.reason || ""),
  }).catch(() => null);
}

async function appendHistory(input: {
  studentId: unknown;
  action: "TRANSFERRED" | "DROPPED_OUT" | "REJOINED";
  fromBatch: BatchSnapshot | null;
  toBatch: BatchSnapshot | null;
  remark: string;
  actor: MovementActor;
  effectiveDate: Date;
  attendanceSnapshot: { from?: AttendanceFootprint; to?: AttendanceFootprint } | null;
}) {
  const { fromBatch, toBatch } = input;
  await StudentMovementLog.create({
    studentId: input.studentId,
    action: input.action,
    fromBatchId: fromBatch?.batchId && mongoose.isValidObjectId(fromBatch.batchId) ? fromBatch.batchId : undefined,
    fromBatchCode: fromBatch?.batchCode || "",
    fromBatchName: fromBatch?.name || "",
    toBatchId: toBatch?.batchId && mongoose.isValidObjectId(toBatch.batchId) ? toBatch.batchId : undefined,
    toBatchCode: toBatch?.batchCode || "",
    toBatchName: toBatch?.name || "",
    remark: input.remark,
    effectiveDate: input.effectiveDate,
    createdBy: mongoose.isValidObjectId(input.actor.id) ? input.actor.id : undefined,
    createdByName: String(input.actor.name || ""),
    createdByRole: String(input.actor.role || ""),
    fromFaculty: fromBatch?.facultyDisplay || "",
    toFaculty: toBatch?.facultyDisplay || "",
    fromSeries: fromBatch?.series || [],
    toSeries: toBatch?.series || [],
    fromSchedule: fromBatch?.schedules || null,
    toSchedule: toBatch?.schedules || null,
    attendanceSnapshot: input.attendanceSnapshot,
  });
}

async function setStudentBatch(studentId: unknown, batch: AnyObj, actor: MovementActor) {
  const batchName = String(batch.name || batch.code || "").trim();
  const batchCode = String(batch.code || batch.batchCode || "").trim().toUpperCase();
  await Student.updateOne({ _id: studentId }, {
    $set: {
      batch: batchName,
      batchCode,
      batchId: batch._id,
      batchIds: [batch._id],
      batchCodes: batchCode ? [batchCode] : [],
      status: "ACTIVE",
      archived: false,
      updatedBy: mongoose.isValidObjectId(actor.id) ? actor.id : undefined,
    },
  });
  await Enrollment.updateMany(
    { studentId, status: "ACTIVE" },
    { $set: { batchId: batch._id, batchNameSnapshot: batchName } },
  ).catch(() => null);
}

export async function shiftStudent(input: {
  student: AnyObj;
  targetBatchId: string;
  remark: string;
  actor: MovementActor;
  effectiveDate?: Date;
}): Promise<{ from: BatchSnapshot | null; to: BatchSnapshot }> {
  const targetId = String(input.targetBatchId || "").trim();
  if (!mongoose.isValidObjectId(targetId)) {
    throw new MovementError("Select a valid destination batch.", 400, "BATCH_REQUIRED");
  }
  const targetBatch = await assertReceivable(await Batch.findById(targetId).lean() as AnyObj | null);
  const currentBatch = await resolveCurrentBatch(input.student);
  if (currentBatch && String(currentBatch._id) === targetId) {
    throw new MovementError("Source and destination batches must be different.", 400, "SAME_BATCH");
  }

  const capacity = Number(targetBatch.capacity || 0);
  const seatsTaken = await batchSeatCount(targetBatch);
  if (capacity > 0 && seatsTaken + 1 > capacity) {
    throw new MovementError(
      `Not enough seats in ${String(targetBatch.code || targetBatch.name || "the target batch")}. Remaining: ${Math.max(0, capacity - seatsTaken)}.`,
      409,
      "CAPACITY",
    );
  }

  const fromSnapshot = currentBatch ? batchSnapshot(currentBatch) : null;
  const toSnapshot = batchSnapshot(targetBatch);
  const studentIds = [String(input.student._id)];
  const fromFootprint = currentBatch ? (await attendanceFootprints(currentBatch, studentIds)).get(studentIds[0]) : undefined;
  const toFootprint = (await attendanceFootprints(targetBatch, studentIds)).get(studentIds[0]);

  await setStudentBatch(input.student._id, targetBatch, input.actor);
  await appendHistory({
    studentId: input.student._id,
    action: "TRANSFERRED",
    fromBatch: fromSnapshot,
    toBatch: toSnapshot,
    remark: input.remark,
    actor: input.actor,
    effectiveDate: input.effectiveDate ?? new Date(),
    attendanceSnapshot: {
      ...(fromFootprint ? { from: fromFootprint } : {}),
      ...(toFootprint ? { to: toFootprint } : {}),
    },
  });

  await writeAudit(input.actor, "SHIFT", input.student, `Shifted student from ${fromSnapshot?.batchCode || "unassigned"} to ${toSnapshot.batchCode}.`, {
    previousValues: fromSnapshot,
    newValues: toSnapshot,
    reason: input.remark,
  });

  return { from: fromSnapshot, to: toSnapshot };
}

export async function dropStudentOut(input: {
  student: AnyObj;
  remark: string;
  actor: MovementActor;
  effectiveDate?: Date;
}): Promise<{ from: BatchSnapshot | null }> {
  if (String(input.student.status || "").toUpperCase() === "DROPPED_OUT") {
    throw new MovementError("Student is already marked as dropped out.", 409, "ALREADY_DROPPED_OUT");
  }
  const currentBatch = await resolveCurrentBatch(input.student);
  const fromSnapshot = currentBatch ? batchSnapshot(currentBatch) : null;
  const studentId = String(input.student._id);
  const footprint = currentBatch ? (await attendanceFootprints(currentBatch, [studentId])).get(studentId) : undefined;

  // Membership only: the student leaves the batch and frees the seat. Fees,
  // payments, attendance, enrollments and history stay untouched.
  await Student.updateOne({ _id: input.student._id }, {
    $set: {
      status: "DROPPED_OUT",
      archived: false,
      batch: "",
      batchCode: "",
      batchId: null,
      batchIds: [],
      batchCodes: [],
      updatedBy: mongoose.isValidObjectId(input.actor.id) ? input.actor.id : undefined,
    },
  });

  await appendHistory({
    studentId: input.student._id,
    action: "DROPPED_OUT",
    fromBatch: fromSnapshot,
    toBatch: null,
    remark: input.remark,
    actor: input.actor,
    effectiveDate: input.effectiveDate ?? new Date(),
    attendanceSnapshot: footprint ? { from: footprint } : null,
  });

  await writeAudit(input.actor, "DROPOUT", input.student, `Marked student as dropped out from ${fromSnapshot?.batchCode || "unassigned"}.`, {
    previousValues: fromSnapshot,
    newValues: null,
    reason: input.remark,
  });

  return { from: fromSnapshot };
}

export async function rejoinStudent(input: {
  student: AnyObj;
  targetBatchId?: string;
  remark: string;
  actor: MovementActor;
  effectiveDate?: Date;
}): Promise<{ to: BatchSnapshot }> {
  if (String(input.student.status || "").toUpperCase() !== "DROPPED_OUT") {
    throw new MovementError("Only dropped-out students can be dropped back to a batch.", 409, "NOT_DROPPED_OUT");
  }

  const requested = String(input.targetBatchId || "").trim();
  let targetBatch: AnyObj | null = null;
  if (requested) {
    if (!mongoose.isValidObjectId(requested)) throw new MovementError("Select a valid batch.", 400, "BATCH_REQUIRED");
    targetBatch = await Batch.findById(requested).lean() as AnyObj | null;
  } else {
    // Fallback: restore to the batch the student was dropped from, if it is
    // still open and has a free seat.
    const lastDrop = await StudentMovementLog.findOne({
      studentId: input.student._id,
      action: "DROPPED_OUT",
    }).sort({ createdAt: -1 }).lean() as AnyObj | null;
    const previousId = String(lastDrop?.fromBatchId ?? "");
    if (mongoose.isValidObjectId(previousId)) {
      targetBatch = await Batch.findById(previousId).lean() as AnyObj | null;
    }
  }

  const batch = await assertReceivable(targetBatch);
  const capacity = Number(batch.capacity || 0);
  const seatsTaken = await batchSeatCount(batch);
  if (capacity > 0 && seatsTaken + 1 > capacity) {
    throw new MovementError(
      `Not enough seats in ${String(batch.code || batch.name || "the selected batch")}. Remaining: ${Math.max(0, capacity - seatsTaken)}.`,
      409,
      "CAPACITY",
    );
  }

  const toSnapshot = batchSnapshot(batch);
  const studentId = String(input.student._id);
  const toFootprint = (await attendanceFootprints(batch, [studentId])).get(studentId);

  await setStudentBatch(input.student._id, batch, input.actor);
  await appendHistory({
    studentId: input.student._id,
    action: "REJOINED",
    fromBatch: null,
    toBatch: toSnapshot,
    remark: input.remark,
    actor: input.actor,
    effectiveDate: input.effectiveDate ?? new Date(),
    attendanceSnapshot: toFootprint ? { to: toFootprint } : null,
  });

  await writeAudit(input.actor, "REJOIN", input.student, `Rejoined student to batch ${toSnapshot.batchCode}.`, {
    previousValues: null,
    newValues: toSnapshot,
    reason: input.remark,
  });

  return { to: toSnapshot };
}
