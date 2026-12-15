import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { duplicateKeyFields, isDuplicateKeyError } from "@/lib/academics/batch-code";
import { pruneOrphanedSlotLocks } from "@/lib/academics/batch-locks";
import {
  expandScheduleSeriesPairs,
  findBatchScheduleConflicts,
  resolveSlotFacultyNames,
  seriesCodesOf,
  slotConflictKey,
  slotKeysOf,
  type SlotLike,
} from "@/lib/academics/batch-slots";
import {
  type BatchLike,
  batchCodeOf,
  batchCodesOf,
  batchMembershipFilter,
  countBatchStudents,
  removeStudentsFromSpecificBatch,
} from "@/lib/academics/student-batches";
import { writeDeletionBackup } from "@/lib/data-safety";
import AuditLog from "@/models/AuditLog";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import Employee from "@/models/Employee";
import Enrollment from "@/models/Enrollment";
import Student from "@/models/Student";

export const runtime = "nodejs";

const slotSchema = z.object({
  day: z.string().trim().min(1).max(20),
  startTime: z.string().trim().min(1).max(20),
  endTime: z.string().trim().min(1).max(20),
  room: z.string().trim().max(80).optional().default(""),
  note: z.string().trim().max(300).optional().default(""),
  workArea: z.string().trim().max(20).optional().default(""),
  series: z.string().trim().max(20).optional().default(""),
  // Day-wise faculty (optional): empty means the batch-level faculty.
  facultyId: z.string().trim().max(40).optional().default(""),
  facultyName: z.string().trim().max(160).optional().default(""),
});

const updateSchema = z.object({
  code: z.string().trim().max(40).optional(),
  name: z.string().trim().min(2).max(180).optional(),
  courseCode: z.string().trim().max(40).optional(),
  facultyId: z.string().trim().optional(),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
  capacity: z.coerce.number().int().min(0).max(5000).optional(),
  status: z.enum(["PLANNED", "ACTIVE", "COMPLETED", "CANCELLED"]).optional(),
  room: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(2000).optional(),
  schedule: z.array(slotSchema).max(100).optional(),
  active: z.boolean().optional(),
});

type Params = { params: Promise<{ id: string }> };

function parseDateInput(value: string | undefined | null): Date | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function GET(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.manage");
    const { id } = await params;
    await connectToDatabase();
    const batch = await Batch.findById(id).lean();
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

    const membership = batchMembershipFilter(batch);
    const [studentCount, sampleStudents] = await Promise.all([
      countBatchStudents(batch).catch(() => 0),
      Student.find(membership)
        .select("fullName studentName stCode studentNumber courseName status batch")
        .sort({ fullName: 1 })
        .limit(50)
        .lean()
        .catch(() => []),
    ]);

    return NextResponse.json({
      item: {
        id: String(batch._id),
        code: batch.code,
        name: batch.name,
        courseId: batch.courseId ? String(batch.courseId) : "",
        courseCode: batch.courseCode || "",
        courseName: batch.courseName || "",
        facultyId: batch.facultyId ? String(batch.facultyId) : "",
        facultyName: batch.facultyName || "",
        startDate: batch.startDate ? new Date(batch.startDate).toISOString().slice(0, 10) : "",
        endDate: batch.endDate ? new Date(batch.endDate).toISOString().slice(0, 10) : "",
        capacity: Number(batch.capacity || 0),
        status: batch.status,
        room: batch.room || "",
        notes: batch.notes || "",
        schedule: Array.isArray(batch.schedule) ? batch.schedule : [],
        active: batch.active !== false,
        students: studentCount,
      },
      students: (sampleStudents as Array<Record<string, unknown>>).map((student) => ({
        id: String(student._id),
        name: String(student.fullName || student.studentName || ""),
        stCode: String(student.stCode || student.studentNumber || ""),
        courseName: String(student.courseName || ""),
        status: String(student.status || ""),
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/get]", message);
    return NextResponse.json({ error: "Unable to load batch." }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: Params) {
  return PATCH(request, { params });
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("courses.manage");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid batch data.", code: "INVALID_INPUT", issues: parsed.error.flatten() }, { status: 400 });
    await connectToDatabase();

    const batch = await Batch.findById(id);
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    const data = parsed.data;
    // Captured before any mutation: the old code and membership still identify
    // the students whose display code must follow a rename.
    const previousCode = batchCodeOf(batch as unknown as BatchLike);
    const membership = batchMembershipFilter(batch as unknown as BatchLike);

    // A batch can never be shrunk below the students already sitting in it.
    if (data.capacity !== undefined && data.capacity > 0) {
      const assigned = await countBatchStudents(batch).catch(() => 0);
      if (data.capacity < assigned) {
        return NextResponse.json(
          {
            ok: false,
            error: `Capacity ${data.capacity} is lower than the ${assigned} student(s) already assigned. Shift students out first or raise the capacity.`,
            code: "CAPACITY_BELOW_ASSIGNED",
            assigned,
          },
          { status: 409 }
        );
      }
    }

    if (data.name !== undefined) batch.name = data.name;
    if (data.capacity !== undefined) batch.capacity = data.capacity;
    if (data.status !== undefined) {
      batch.status = data.status;
      if (data.status === "CANCELLED") batch.active = false;
      if (data.status === "ACTIVE" || data.status === "PLANNED") batch.active = true;
    }
    if (data.room !== undefined) batch.room = data.room;
    if (data.notes !== undefined) batch.notes = data.notes;

    const nextFacultyId = data.facultyId !== undefined
      ? (data.facultyId.trim() || "")
      : (batch.facultyId ? String(batch.facultyId) : "");

    if (data.schedule !== undefined) {
      // Expand each selected series server-side into its full Theory+Lab pair so a
      // batch can never be saved with only half a series.
      const expandedSlots = expandScheduleSeriesPairs(
        data.schedule.map((slot) => ({
          ...slot,
          room: slot.room || "",
          note: slot.note || "",
          workArea: slot.workArea || "",
          series: (slot.series || "").toUpperCase(),
        })),
        {
          facultyId: nextFacultyId,
          facultyName: String((batch as { facultyName?: string }).facultyName || ""),
          room: String((batch as { room?: string }).room || ""),
        }
      );
      const normalizedSlots = await resolveSlotFacultyNames(expandedSlots);
      const internalKeys = normalizedSlots
        .filter((slot) => slot.day && slot.startTime && slot.workArea)
        .map((slot) => slotConflictKey(slot.day, slot.startTime, slot.workArea));
      if (internalKeys.length !== new Set(internalKeys).size) {
        return NextResponse.json({ error: "Duplicate slot selection in batch schedule.", code: "DUPLICATE_SLOT" }, { status: 400 });
      }

      await pruneOrphanedSlotLocks();

      // The batch's own slots/faculty are excluded, so re-saving an unchanged
      // edit can never report a conflict against itself.
      const { slotConflicts, facultyConflicts } = await findBatchScheduleConflicts({
        schedule: normalizedSlots,
        excludeId: String(batch._id),
        facultyId: nextFacultyId,
      });

      if (slotConflicts.length) {
        const first = slotConflicts[0];
        return NextResponse.json(
          {
            ok: false,
            error: `Slot already occupied (${first.day} ${first.startTime} ${first.workArea}) by batch ${first.batchCode}.`,
            code: "SLOT_OCCUPIED",
            conflicts: slotConflicts.map((conflict) => ({ type: "slot", ...conflict })),
          },
          { status: 409 }
        );
      }
      if (facultyConflicts.length) {
        const first = facultyConflicts[0];
        return NextResponse.json(
          {
            ok: false,
            error: `Faculty${first.facultyName ? ` ${first.facultyName}` : ""} is already scheduled at ${first.day} ${first.startTime} with batch ${first.batchCode}.`,
            code: "FACULTY_BUSY",
            conflicts: facultyConflicts.map((conflict) => ({ type: "faculty", ...conflict })),
          },
          { status: 409 }
        );
      }

      batch.schedule = normalizedSlots as never;
      batch.series = seriesCodesOf(normalizedSlots) as never;
      batch.slotKeys = slotKeysOf(normalizedSlots) as never;
    } else if (data.facultyId !== undefined && nextFacultyId) {
      // Faculty changed without touching the timetable: the existing slots must
      // still be free for the new teacher.
      const { facultyConflicts } = await findBatchScheduleConflicts({
        schedule: (Array.isArray(batch.schedule) ? batch.schedule : []) as SlotLike[],
        excludeId: String(batch._id),
        facultyId: nextFacultyId,
      });
      if (facultyConflicts.length) {
        const first = facultyConflicts[0];
        return NextResponse.json(
          {
            ok: false,
            error: `Faculty${first.facultyName ? ` ${first.facultyName}` : ""} is already scheduled at ${first.day} ${first.startTime} with batch ${first.batchCode}.`,
            code: "FACULTY_BUSY",
            conflicts: facultyConflicts.map((conflict) => ({ type: "faculty", ...conflict })),
          },
          { status: 409 }
        );
      }
    }
    if (data.active !== undefined) batch.active = data.active;

    if (data.courseCode !== undefined) {
      const code = data.courseCode.trim().toUpperCase();
      if (!code) {
        batch.courseId = undefined as never;
        batch.courseCode = "";
        batch.courseName = "";
      } else {
        const course = await Course.findOne({ code }).select("_id code name").lean();
        if (!course) return NextResponse.json({ error: "Selected course was not found.", code: "COURSE_NOT_FOUND" }, { status: 400 });
        batch.courseId = course._id as never;
        batch.courseCode = String(course.code);
        batch.courseName = String(course.name || "");
      }
    }

    if (data.facultyId !== undefined) {
      const facultyId = data.facultyId.trim();
      if (!facultyId) {
        batch.facultyId = undefined as never;
        batch.facultyName = "";
      } else {
        if (!mongoose.isValidObjectId(facultyId)) {
          return NextResponse.json({ error: "Selected faculty id is invalid.", code: "FACULTY_INVALID" }, { status: 400 });
        }
        const employee = await Employee.findById(facultyId).select("_id fullName").lean();
        if (!employee) return NextResponse.json({ error: "Selected faculty was not found.", code: "FACULTY_NOT_FOUND" }, { status: 400 });
        batch.facultyId = employee._id as never;
        batch.facultyName = String((employee as { fullName?: string }).fullName || "");
      }
    }

    const startDate = data.startDate !== undefined ? parseDateInput(data.startDate) : batch.startDate;
    const endDate = data.endDate !== undefined ? parseDateInput(data.endDate) : batch.endDate;
    if (startDate && endDate && endDate < startDate) {
      return NextResponse.json({ error: "End date cannot be before start date.", code: "INVALID_DATES" }, { status: 400 });
    }
    if (data.startDate !== undefined) batch.startDate = startDate as never;
    if (data.endDate !== undefined) batch.endDate = endDate as never;

    // Batch code rename (checked against every other batch, never itself).
    let renamedTo = previousCode;
    if (data.code !== undefined) {
      const nextCode = data.code.trim().toUpperCase();
      if (!nextCode) {
        return NextResponse.json({ ok: false, error: "Batch code cannot be empty.", code: "INVALID_INPUT" }, { status: 400 });
      }
      if (nextCode !== previousCode) {
        const owner = await Batch.findOne({
          $or: [{ code: nextCode }, { batchCode: nextCode }],
          _id: { $ne: batch._id },
        }).select("_id code name").lean();
        if (owner) {
          return NextResponse.json(
            {
              ok: false,
              error: `Batch code ${nextCode} already belongs to ${owner.code || owner.batchCode || ""} — ${owner.name || ""}. Choose another code.`,
              code: "BATCH_CODE_TAKEN",
              conflicts: [{ type: "batchCode", batchCode: String(owner.code || ""), batchName: String(owner.name || "") }],
            },
            { status: 409 }
          );
        }
        batch.code = nextCode;
        batch.batchCode = nextCode;
        renamedTo = nextCode;
      }
    }

    // Keep the legacy identifiers populated so old unique indexes stay valid.
    if (!String(batch.batchCode || "").trim()) batch.batchCode = String(batch.code || "").toUpperCase();
    if (!String(batch.branchId || "").trim()) batch.branchId = "ISLAMPUR";

    batch.updatedBy = actor.id as never;
    await batch.save();

    // Rosters and student badges read `batchCode` from the student document, so
    // a rename must propagate or the two would disagree.
    if (renamedTo !== previousCode) {
      await Student.updateMany(membership, { $set: { batchCode: renamedTo } }).catch(() => null);
      if (previousCode) {
        await Student.updateMany(membership, { $pull: { batchCodes: previousCode } }).catch(() => null);
      }
      await Student.updateMany(membership, { $addToSet: { batchCodes: renamedTo } }).catch(() => null);
    }

    // Legacy reservation rows are never the source of truth (the timetable reads
    // `Batch`), but clearing this batch's rows keeps older screens consistent.
    if (data.schedule !== undefined || data.status !== undefined) {
      const codes = batchCodesOf({ ...(batch.toObject() as unknown as BatchLike), code: previousCode, batchCode: previousCode });
      await Batch.db.collection("batchslotlocks").deleteMany({
        $or: [{ batchId: batch._id }, ...(codes.length ? [{ batchCode: { $in: codes } }] : [])],
      }).catch(() => null);
    }

    return NextResponse.json({ ok: true, id: String(batch._id), code: String(batch.code || ""), renamedFrom: renamedTo !== previousCode ? previousCode : "" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    if (isDuplicateKeyError(error)) {
      const fields = duplicateKeyFields(error);
      return NextResponse.json(
        { ok: false, error: `Duplicate value: ${fields.join(", ") || "unique field"} already exists.`, code: "DUPLICATE_KEY", conflicts: fields.map((field) => ({ type: "duplicate", field })) },
        { status: 409 }
      );
    }
    console.error("[batches/update]", message, error);
    return NextResponse.json({ ok: false, error: message || "Unable to update batch.", code: "BATCH_UPDATE_FAILED" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("courses.manage");
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    await connectToDatabase();

    const batchDocument = await Batch.findById(id);
    if (!batchDocument) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    const batch = batchDocument.toObject() as unknown as BatchLike;
    const codes = batchCodesOf(batch);

    // 1. Collect affected students + enrollments for the audit snapshot.
    const membership = batchMembershipFilter(batch);
    const [students, enrollments] = await Promise.all([
      Student.find(membership)
        .select("_id fullName studentName stCode studentNumber batch batchCode batchId batchIds batchCodes")
        .lean(),
      Enrollment.find({ batchId: batchDocument._id })
        .select("_id studentId courseNameSnapshot batchId batchNameSnapshot")
        .lean()
        .catch(() => []),
    ]);

    const snapshot = {
      batchCode: String(batchDocument.code || ""),
      batchName: String(batchDocument.name || ""),
      courseCode: String(batchDocument.courseCode || ""),
      courseName: String(batchDocument.courseName || ""),
      series: Array.isArray(batchDocument.series) ? batchDocument.series : [],
      schedule: Array.isArray(batchDocument.schedule) ? batchDocument.schedule : [],
      facultyId: batchDocument.facultyId ? String(batchDocument.facultyId) : "",
      facultyName: String(batchDocument.facultyName || ""),
      capacity: Number(batchDocument.capacity || 0),
      status: String(batchDocument.status || ""),
      affectedStudentCount: students.length,
      affectedStudentIds: students.map((student) => String(student._id)),
      deletedAt: new Date().toISOString(),
      deletedBy: actor.id,
    };

    // 2. Best-effort backup, then an additive audit log. A read-only or
    //    serverless filesystem must never block a batch delete: only the batch
    //    link is removed and no student/fee document is ever destroyed, so the
    //    delete proceeds and the warning is reported back to the UI.
    let backupWarning = "";
    await writeDeletionBackup({
      area: "batch-delete",
      requestedBy: actor.id,
      filters: { batchId: id, codes },
      documents: {
        batches: [batch],
        students: students as Array<Record<string, unknown>>,
        enrollments: enrollments as Array<Record<string, unknown>>,
      },
    }).catch((error) => {
      backupWarning = error instanceof Error ? error.message : "Backup file could not be written.";
      console.error("[batches/delete] backup skipped", backupWarning);
      return null;
    });

    await AuditLog.create({
      actorId: actor.id,
      actorName: String((actor as { name?: string }).name || ""),
      actorRole: String((actor as { role?: string }).role || ""),
      action: "DELETE",
      entityType: "Batch",
      entityId: String(batchDocument._id),
      summary: `Deleted batch ${snapshot.batchCode} (${snapshot.batchName}); detached ${students.length} student(s). Student/fee/history data preserved.`,
      previousValues: snapshot,
      newValues: null,
      reason: "Batch deleted from Batches & Timetable screen",
    }).catch((error) => {
      console.error("[batches/delete] audit snapshot failed", error instanceof Error ? error.message : error);
    });

    // 3. Detach students from this batch only (other batches stay intact).
    const removal = await removeStudentsFromSpecificBatch({
      batch,
      studentIds: students.map((student) => String(student._id)),
      actorId: actor.id,
    });

    // 4. Release the timetable reservations. Only rows for this batch are removed.
    await Batch.db.collection("batchslotlocks").deleteMany({
      $or: [
        { batchId: batchDocument._id },
        ...(codes.length ? [{ batchCode: { $in: codes } }] : []),
      ],
    }).catch(() => null);

    // 5. Hard-delete the batch document itself so it never shows in registers,
    //    dropdowns, search, timetable or student rosters again.
    await Batch.findByIdAndDelete(batchDocument._id);

    // 6. Sweep any legacy reservation rows that no longer point at a live
    //    batch (including ones from this batch that lacked a batchId).
    const prunedLocks = await pruneOrphanedSlotLocks().catch(() => 0);

    return NextResponse.json({
      ok: true,
      deleted: true,
      deletedBatchId: String(batchDocument._id),
      batchCode: snapshot.batchCode,
      releasedSeries: snapshot.series,
      detachedStudents: removal.removed,
      affectedStudentCount: students.length,
      prunedLocks,
      backupWarning,
      message: `Batch ${snapshot.batchCode} deleted. ${removal.removed} student(s) detached; their fees, payments, attendance and movement history are untouched. All timetable slots are available again.`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/delete]", message, error);
    return NextResponse.json({ ok: false, error: message || "Unable to delete batch.", code: "BATCH_DELETE_FAILED" }, { status: 500 });
  }
}
