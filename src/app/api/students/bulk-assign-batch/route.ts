import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import {
  addStudentsToBatch,
  batchCodeOf,
  type BatchLike,
  countBatchStudentsForMany,
} from "@/lib/academics/student-batches";
import {
  batchOptionCourseDisplay,
  batchOptionFacultyDisplay,
  batchOptionSchedule,
  batchOptionSeries,
  batchOptionTimingSummary,
} from "@/lib/academics/batch-option";
import Batch from "@/models/Batch";

export const runtime = "nodejs";

const bodySchema = z.object({
  batchId: z.string().trim().min(1),
  studentIds: z.array(z.string().trim().min(1)).min(1).max(500),
});

export async function GET() {
  try {
    await requirePermission("courses.manage");
    await connectToDatabase();
    const batches = await Batch.find({ active: { $ne: false } })
      .select("code batchCode name courseCode courseName capacity status startDate endDate schedule facultyName series")
      .sort({ status: 1, createdAt: -1 })
      .limit(500)
      .lean();

    // Only batches that can receive students are offered. Counts are exact
    // single-batch counts (ObjectId link, legacy code fallback).
    const liveBatches = batches.filter((batch) => {
      const status = String(batch.status || "").toUpperCase();
      return status === "PLANNED" || status === "ACTIVE" || status === "";
    });

    const counts = await countBatchStudentsForMany(liveBatches as unknown as BatchLike[]);

    const items = liveBatches.map((batch) => {
      const capacity = Number(batch.capacity || 0);
      const assignedCount = counts.get(String(batch._id)) ?? 0;
      const remaining = capacity > 0 ? Math.max(0, capacity - assignedCount) : null;
      const status = String(batch.status || "PLANNED").toUpperCase();
      const series = batchOptionSeries(batch as never);
      const schedule = batchOptionSchedule(batch as never).map((slot) => ({
        day: String(slot.day || ""),
        time: String(slot.startTime || ""),
        startTime: String(slot.startTime || ""),
        endTime: String(slot.endTime || ""),
        slot: String(slot.workArea || ""),
        series: String(slot.series || ""),
        facultyId: String(slot.facultyId || ""),
        facultyName: String(slot.facultyName || ""),
      }));
      return {
        id: String(batch._id),
        batchCode: batchCodeOf(batch as BatchLike),
        name: String(batch.name || ""),
        courseCode: String(batch.courseCode || ""),
        courseName: String(batch.courseName || ""),
        courseDisplay: batchOptionCourseDisplay(batch as never),
        series,
        schedules: schedule,
        schedule: Array.isArray(batch.schedule) ? batch.schedule : [],
        facultyName: String(batch.facultyName || ""),
        facultyDisplay: batchOptionFacultyDisplay(batch as never),
        timingSummary: batchOptionTimingSummary(batch as never),
        capacity,
        assignedCount,
        remaining,
        status,
        available: (status === "PLANNED" || status === "ACTIVE" || status === "") && (remaining === null || remaining > 0),
      };
    });

    return NextResponse.json({ items });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[students/bulk-assign-batch:get]", message);
    return NextResponse.json({ error: "Unable to load batches." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.update");
    await requirePermission("courses.manage");
    const body = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    await connectToDatabase();

    const batch = await Batch.findById(parsed.data.batchId).lean();
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    if (!["PLANNED", "ACTIVE"].includes(String(batch.status))) {
      return NextResponse.json({ error: "Only Planned or Active batches can receive students.", code: "BATCH_NOT_OPEN" }, { status: 409 });
    }

    // Any-course assignment is allowed (manual admin decision). A student can
    // belong to only ONE batch: moving them must go through Shift Batch.
    const result = await addStudentsToBatch({
      studentIds: parsed.data.studentIds,
      batch,
      actorId: actor.id,
    });

    if (!result.ok) {
      const status = result.code === "ALREADY_ASSIGNED" || result.code === "CAPACITY" ? 409 : 404;
      return NextResponse.json(
        { ok: false, error: result.message, code: result.code, ...(result.details || {}) },
        { status }
      );
    }

    return NextResponse.json({
      ok: true,
      assigned: result.added,
      skipped: result.skipped,
      skippedIds: result.skippedIds,
      remaining: result.remaining,
      assignedCount: result.assignedCount,
      batchCode: batchCodeOf(batch as BatchLike),
      batchName: batch.name,
      note: result.skipped ? `${result.skipped} student(s) were already in this batch and were skipped.` : undefined,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[students/bulk-assign-batch:post]", message);
    return NextResponse.json({ error: "Unable to assign students to batch." }, { status: 500 });
  }
}
