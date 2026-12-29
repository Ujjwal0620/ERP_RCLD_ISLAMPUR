import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { duplicateKeyFields, isDuplicateKeyError, nextBatchCode } from "@/lib/academics/batch-code";
import { pruneOrphanedSlotLocks } from "@/lib/academics/batch-locks";
import { expandScheduleSeriesPairs, findBatchScheduleConflicts, resolveSlotFacultyNames, seriesCodesOf, slotConflictKey, slotKeysOf } from "@/lib/academics/batch-slots";
import { countBatchStudentsForMany } from "@/lib/academics/student-batches";
import {
  batchOptionFacultyDisplay,
  batchOptionSchedule,
  batchOptionSeries,
  batchOptionTimingSummary,
} from "@/lib/academics/batch-option";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import Employee from "@/models/Employee";

export const runtime = "nodejs";
export const preferredRegion = "bom1";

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

const createSchema = z.object({
  code: z.string().trim().max(40).optional().default(""),
  name: z.string().trim().min(2).max(180),
  courseCode: z.string().trim().max(40).optional().default(""),
  facultyId: z.string().trim().optional().default(""),
  startDate: z.string().trim().optional().default(""),
  endDate: z.string().trim().optional().default(""),
  capacity: z.coerce.number().int().min(0).max(5000).optional().default(0),
  status: z.enum(["PLANNED", "ACTIVE", "COMPLETED", "CANCELLED"]).optional().default("PLANNED"),
  room: z.string().trim().max(80).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
  schedule: z.array(slotSchema).max(500).optional().default([]),
});

/** Empty strings become null; invalid values also become null (never Invalid Date). */
function parseDateInput(value: string | undefined | null): Date | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeSchedule(schedule: z.infer<typeof slotSchema>[]) {
  return schedule.map((slot) => ({
    ...slot,
    room: slot.room || "",
    note: slot.note || "",
    workArea: slot.workArea || "",
    series: (slot.series || "").toUpperCase(),
  }));
}

function conflictPayload(
  code: "SLOT_OCCUPIED" | "FACULTY_BUSY" | "BATCH_CODE_TAKEN",
  error: string,
  conflicts: Array<Record<string, unknown>>
) {
  return NextResponse.json({ ok: false, error, code, conflicts }, { status: 409 });
}

export async function GET(request: Request) {
  try {
    await requirePermission("courses.manage");
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") || "").trim();
    const status = (url.searchParams.get("status") || "").trim().toUpperCase();
    const courseCode = (url.searchParams.get("courseCode") || "").trim().toUpperCase();
    const includeArchived = url.searchParams.get("includeArchived") === "1";
    await connectToDatabase();

    const filter: Record<string, unknown> = {};
    if (!includeArchived) filter.active = { $ne: false };
    if (status && ["PLANNED", "ACTIVE", "COMPLETED", "CANCELLED"].includes(status)) filter.status = status;
    if (courseCode) filter.courseCode = courseCode;
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(escaped, "i");
      filter.$or = [{ code: rx }, { name: rx }, { courseCode: rx }, { courseName: rx }, { facultyName: rx }, { room: rx }];
    }

    const batches = await Batch.find(filter).sort({ active: -1, status: 1, createdAt: -1 }).limit(500).lean();

    // Exact single-batch counts. Two same-named batches (e.g. both `DOM`) can
    // never inherit each other's students.
    const counts = await countBatchStudentsForMany(batches as never);

    return NextResponse.json({
      items: batches.map((batch) => {
        const capacity = Number(batch.capacity || 0);
        const assignedCount = counts.get(String(batch._id)) ?? 0;
        const remaining = capacity > 0 ? Math.max(0, capacity - assignedCount) : null;
        const status = String(batch.status || "");
        const schedule = batchOptionSchedule(batch as never).map((slot) => ({
          day: String(slot.day || ""),
          startTime: String(slot.startTime || ""),
          endTime: String(slot.endTime || ""),
          room: String(slot.room || ""),
          note: String(slot.note || ""),
          workArea: String(slot.workArea || ""),
          series: String(slot.series || ""),
        }));
        return {
          id: String(batch._id),
          code: batch.code,
          batchCode: String(batch.code || batch.batchCode || "").trim().toUpperCase(),
          name: batch.name,
          courseId: batch.courseId ? String(batch.courseId) : "",
          courseCode: batch.courseCode || "",
          courseName: batch.courseName || "",
          facultyId: batch.facultyId ? String(batch.facultyId) : "",
          facultyName: batch.facultyName || "",
          facultyDisplay: batchOptionFacultyDisplay(batch as never),
          startDate: batch.startDate ? new Date(batch.startDate).toISOString().slice(0, 10) : "",
          endDate: batch.endDate ? new Date(batch.endDate).toISOString().slice(0, 10) : "",
          capacity,
          assignedCount,
          remaining,
          available: (status === "PLANNED" || status === "ACTIVE" || status === "") && (remaining === null || remaining > 0),
          status: batch.status,
          room: batch.room || "",
          notes: batch.notes || "",
          series: batchOptionSeries(batch as never),
          schedule,
          schedules: schedule,
          timingSummary: batchOptionTimingSummary(batch as never),
          active: batch.active !== false,
          students: assignedCount,
          createdAt: batch.createdAt,
        };
      }),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/list]", message);
    return NextResponse.json({ error: "Unable to load batches." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("courses.manage");
    const body = await request.json().catch(() => ({}));
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid batch data.", code: "INVALID_INPUT", issues: parsed.error.flatten() }, { status: 400 });
    await connectToDatabase();

    const data = parsed.data;
    const requestedCode = data.code.trim().toUpperCase();

    // An explicitly requested code is checked up front so the admin sees which
    // batch already owns it instead of a generic "save failed".
    if (requestedCode) {
      const owner = await Batch.findOne({ $or: [{ code: requestedCode }, { batchCode: requestedCode }] })
        .select("_id code batchCode name")
        .lean();
      if (owner) {
        return conflictPayload("BATCH_CODE_TAKEN", `Batch code ${requestedCode} already exists (batch ${owner.code || owner.batchCode || ""} — ${owner.name || ""}). Leave the code blank to auto-generate one.`, [
          { type: "batchCode", batchCode: String(owner.code || owner.batchCode || ""), batchName: String(owner.name || "") },
        ]);
      }
    }

    let courseId = undefined as undefined | mongoose.Types.ObjectId;
    let courseName = "";
    let courseCode = data.courseCode.trim().toUpperCase();
    if (courseCode) {
      const course = await Course.findOne({ code: courseCode }).select("_id code name active").lean();
      if (!course) return NextResponse.json({ error: "Selected course was not found.", code: "COURSE_NOT_FOUND" }, { status: 400 });
      courseId = course._id as mongoose.Types.ObjectId;
      courseCode = String(course.code);
      courseName = String(course.name || "");
    }

    let facultyId = undefined as undefined | mongoose.Types.ObjectId;
    let facultyName = "";
    if (data.facultyId) {
      if (!mongoose.isValidObjectId(data.facultyId)) {
        return NextResponse.json({ error: "Selected faculty id is invalid.", code: "FACULTY_INVALID" }, { status: 400 });
      }
      const employee = await Employee.findById(data.facultyId).select("_id fullName status").lean();
      if (!employee) return NextResponse.json({ error: "Selected faculty was not found.", code: "FACULTY_NOT_FOUND" }, { status: 400 });
      facultyId = employee._id as mongoose.Types.ObjectId;
      facultyName = String((employee as { fullName?: string }).fullName || "");
    }

    const startDate = parseDateInput(data.startDate);
    const endDate = parseDateInput(data.endDate);
    if (startDate && endDate && endDate < startDate) {
      return NextResponse.json({ error: "End date cannot be before start date.", code: "INVALID_DATES" }, { status: 400 });
    }

    // Expand each selected series server-side into its full Theory+Lab pair so a
    // batch can never be saved with only half a series. Then resolve faculty names.
    const expandedSlots = expandScheduleSeriesPairs(normalizeSchedule(data.schedule), {
      facultyId: facultyId ? String(facultyId) : "",
      facultyName,
      room: data.room,
    });
    const normalizedSlots = await resolveSlotFacultyNames(expandedSlots);
    const internalKeys = normalizedSlots
      .filter((slot) => slot.day && slot.startTime && slot.workArea)
      .map((slot) => slotConflictKey(slot.day, slot.startTime, slot.workArea));
    if (internalKeys.length !== new Set(internalKeys).size) {
      return NextResponse.json({ error: "Duplicate slot selection in batch schedule.", code: "DUPLICATE_SLOT" }, { status: 400 });
    }

    // Clear stale legacy timetable reservations left by deleted batches before
    // validating, so they cannot produce a false conflict.
    await pruneOrphanedSlotLocks();

    const { slotConflicts, facultyConflicts } = await findBatchScheduleConflicts({
      schedule: normalizedSlots,
      facultyId: facultyId ? String(facultyId) : "",
    });

    if (slotConflicts.length) {
      const first = slotConflicts[0];
      return conflictPayload(
        "SLOT_OCCUPIED",
        `Slot already occupied (${first.day} ${first.startTime} ${first.workArea}) by batch ${first.batchCode}.`,
        slotConflicts.map((conflict) => ({ type: "slot", ...conflict }))
      );
    }

    if (facultyConflicts.length) {
      const first = facultyConflicts[0];
      return conflictPayload(
        "FACULTY_BUSY",
        `Faculty ${facultyName || "selected"} is already scheduled at ${first.day} ${first.startTime} with batch ${first.batchCode}.`,
        facultyConflicts.map((conflict) => ({ type: "faculty", ...conflict }))
      );
    }

    let finalCode = requestedCode;
    let createdId = "";

    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (!finalCode) finalCode = await nextBatchCode();
      try {
        const created = await Batch.create({
          code: finalCode,
          batchCode: finalCode,
          branchId: "ISLAMPUR",
          createdByEmployeeId: actor.employeeId || null,
          createdByUserId: actor.id,
          name: data.name,
          courseId,
          courseCode,
          courseName,
          facultyId,
          facultyName,
          startDate,
          endDate,
          capacity: data.capacity,
          status: data.status,
          room: data.room,
          notes: data.notes,
          schedule: normalizedSlots,
          series: seriesCodesOf(normalizedSlots),
          slotKeys: slotKeysOf(normalizedSlots),
          active: data.status !== "CANCELLED",
          createdBy: actor.id,
          updatedBy: actor.id,
        });
        createdId = String(created._id);
        break;
      } catch (error) {
        if (!isDuplicateKeyError(error)) throw error;
        const fields = duplicateKeyFields(error);
        const isCodeCollision = fields.some((field) => /code/i.test(field));
        if (!isCodeCollision) throw error;
        if (requestedCode) {
          return NextResponse.json(
            { ok: false, error: `Batch code ${requestedCode} is already in use. Please choose another code or leave it blank.`, code: "BATCH_CODE_TAKEN" },
            { status: 409 }
          );
        }
        // Auto-generated code raced with another request: take the next counter value.
        finalCode = "";
      }
    }

    if (!createdId) {
      return NextResponse.json(
        { ok: false, error: "Could not generate a unique batch code after several attempts. Please try again.", code: "BATCH_CODE_RETRY" },
        { status: 409 }
      );
    }

    return NextResponse.json({ ok: true, id: createdId, code: finalCode }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    if (isDuplicateKeyError(error)) {
      const fields = duplicateKeyFields(error);
      return NextResponse.json(
        {
          ok: false,
          error: `Duplicate value rejected by the database: ${fields.join(", ") || "unique field"}. Please change it and try again.`,
          code: "DUPLICATE_KEY",
          conflicts: fields.map((field) => ({ type: "duplicate", field })),
        },
        { status: 409 }
      );
    }
    const name = (error as { name?: string } | null)?.name;
    if (name === "CastError" || name === "ValidationError" || name === "StrictModeError") {
      return NextResponse.json({ ok: false, error: `Invalid batch data: ${message || "validation failed"}`, code: "INVALID_INPUT" }, { status: 400 });
    }
    console.error("[batches/create]", message, error);
    return NextResponse.json({ ok: false, error: message || "Unable to create batch.", code: "BATCH_CREATE_FAILED" }, { status: 500 });
  }
}
