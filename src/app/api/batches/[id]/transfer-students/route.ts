import { NextResponse } from "next/server";
import { z } from "zod";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import {
  MovementError,
  batchSeatCount,
  currentBatchIdOf,
  shiftStudent,
  type MovementActor,
} from "@/lib/academics/batch-movement";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  studentIds: z.array(z.string().trim().min(1)).min(1).max(200),
  toBatchId: z.string().trim().min(1),
  remark: z.string().trim().min(3, "A remark of at least 3 characters is required.").max(1000),
  effectiveDate: z.string().trim().optional().default(""),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requirePermission("students.update");
    await requirePermission("courses.manage");
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request.", code: "INVALID_INPUT" },
        { status: 400 },
      );
    }

    await connectToDatabase();
    const sourceBatch = await Batch.findById(id).lean() as Record<string, unknown> | null;
    if (!sourceBatch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

    const targetId = parsed.data.toBatchId;
    if (targetId === id) {
      return NextResponse.json({ error: "Source and destination batches must be different.", code: "SAME_BATCH" }, { status: 400 });
    }
    const targetBatch = await Batch.findById(targetId).lean() as Record<string, unknown> | null;
    if (!targetBatch) return NextResponse.json({ error: "Destination batch was not found." }, { status: 404 });
    const targetStatus = String(targetBatch.status || "").toUpperCase();
    if (targetBatch.active === false || !["PLANNED", "ACTIVE"].includes(targetStatus)) {
      return NextResponse.json(
        { error: "Only Planned or Active batches can receive students.", code: "BATCH_NOT_OPEN" },
        { status: 409 },
      );
    }

    const uniqueIds = [...new Set(parsed.data.studentIds)];
    const students = await Student.find({ _id: { $in: uniqueIds } })
      .select("_id fullName studentName stCode studentNumber status batch batchCode batchId batchIds batchCodes")
      .lean();
    if (students.length !== uniqueIds.length) {
      return NextResponse.json({ error: "Some selected students were not found.", code: "STUDENTS_NOT_FOUND" }, { status: 404 });
    }

    const notInSource = (students as unknown as Record<string, unknown>[]).filter(
      (student) => currentBatchIdOf(student) !== id,
    );
    if (notInSource.length) {
      return NextResponse.json(
        {
          error: `${notInSource.length} selected student(s) are no longer in this batch. Refresh the sheet and try again.`,
          code: "STUDENT_NOT_IN_SOURCE",
        },
        { status: 409 },
      );
    }

    const capacity = Number(targetBatch.capacity || 0);
    const seatsTaken = await batchSeatCount(targetBatch);
    if (capacity > 0 && seatsTaken + students.length > capacity) {
      return NextResponse.json(
        {
          error: `Not enough seats in ${String(targetBatch.code || targetBatch.name || "the target batch")}. Remaining: ${Math.max(0, capacity - seatsTaken)}.`,
          code: "CAPACITY",
          remaining: Math.max(0, capacity - seatsTaken),
          requested: students.length,
        },
        { status: 409 },
      );
    }

    const actor: MovementActor = {
      id: String(user.id),
      name: String((user as { name?: string }).name || ""),
      role: String((user as { role?: string }).role || ""),
    };
    const effectiveRaw = parsed.data.effectiveDate ? new Date(parsed.data.effectiveDate) : null;
    const effectiveDate = effectiveRaw && !Number.isNaN(effectiveRaw.getTime()) ? effectiveRaw : new Date();

    // Sequential on purpose: each shift re-counts the destination seats so two
    // concurrent requests can never overfill a batch.
    for (const student of students as unknown as Record<string, unknown>[]) {
      await shiftStudent({
        student,
        targetBatchId: targetId,
        remark: parsed.data.remark.trim(),
        actor,
        effectiveDate,
      });
    }

    return NextResponse.json({
      ok: true,
      shifted: students.length,
      fromBatchCode: String(sourceBatch.code || sourceBatch.batchCode || ""),
      toBatchCode: String(targetBatch.code || targetBatch.batchCode || ""),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    if (error instanceof MovementError) {
      return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: error.status });
    }
    console.error("[batches/transfer-students:post]", message);
    return NextResponse.json({ error: "Unable to shift the selected students." }, { status: 500 });
  }
}
