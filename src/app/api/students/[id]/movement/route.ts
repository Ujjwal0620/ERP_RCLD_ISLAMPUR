import { NextResponse } from "next/server";
import { z } from "zod";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Student from "@/models/Student";
import StudentMovementLog from "@/models/StudentMovementLog";
import {
  MovementError,
  dropStudentOut,
  rejoinStudent,
  shiftStudent,
  type MovementActor,
} from "@/lib/academics/batch-movement";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  action: z.enum(["TRANSFERRED", "DROPPED_OUT", "REJOINED"]),
  fromBatchId: z.string().trim().optional().default(""),
  toBatchId: z.string().trim().optional().default(""),
  remark: z.string().trim().min(3, "A remark of at least 3 characters is required.").max(1000),
  effectiveDate: z.string().trim().optional().default(""),
});

async function findStudent(id: string) {
  if (mongoose.isValidObjectId(id)) {
    const s = await Student.findById(id);
    if (s) return s;
  }
  return Student.findOne({ $or: [{ stCode: id }, { normalizedStCode: id }, { studentNumber: id }, { regnNo: id }] });
}

function snapshotOf(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function serialiseLog(item: Record<string, unknown>) {
  return {
    id: String(item._id),
    action: item.action,
    fromBatchId: item.fromBatchId ? String(item.fromBatchId) : "",
    fromBatchCode: item.fromBatchCode || "",
    fromBatchName: item.fromBatchName || "",
    toBatchId: item.toBatchId ? String(item.toBatchId) : "",
    toBatchCode: item.toBatchCode || "",
    toBatchName: item.toBatchName || "",
    remark: item.remark || "",
    effectiveDate: item.effectiveDate,
    createdAt: item.createdAt,
    createdByName: item.createdByName || "",
    createdByRole: item.createdByRole || "",
    fromFaculty: item.fromFaculty || "",
    toFaculty: item.toFaculty || "",
    fromSeries: Array.isArray(item.fromSeries) ? item.fromSeries : [],
    toSeries: Array.isArray(item.toSeries) ? item.toSeries : [],
    fromSchedule: item.fromSchedule ?? null,
    toSchedule: item.toSchedule ?? null,
    attendanceSnapshot: snapshotOf(item.attendanceSnapshot),
    previousBatches: Array.isArray(item.previousBatches) ? item.previousBatches : null,
  };
}

export async function GET(_req: Request, { params }: Params) {
  try {
    await requirePermission("students.read");
    const { id } = await params;
    await connectToDatabase();
    const student = await findStudent(id);
    if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    const items = await StudentMovementLog.find({ studentId: student._id }).sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({ items: (items as unknown as Record<string, unknown>[]).map(serialiseLog) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[students/movement:get]", message);
    return NextResponse.json({ error: "Unable to load movement history." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requirePermission("students.update");
    await requirePermission("courses.manage");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid data.", code: "INVALID_INPUT" },
        { status: 400 },
      );
    }
    await connectToDatabase();

    const student = await findStudent(id);
    if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    const s = student.toObject() as Record<string, unknown>;

    // The actor always comes from the verified session, never from the client.
    const actor: MovementActor = {
      id: String(user.id),
      name: String((user as { name?: string }).name || ""),
      role: String((user as { role?: string }).role || ""),
    };
    const effectiveRaw = parsed.data.effectiveDate ? new Date(parsed.data.effectiveDate) : null;
    const effectiveDate = effectiveRaw && !Number.isNaN(effectiveRaw.getTime()) ? effectiveRaw : new Date();
    const remark = parsed.data.remark.trim();

    if (parsed.data.action === "DROPPED_OUT") {
      await dropStudentOut({ student: s, remark, actor, effectiveDate });
      return NextResponse.json({ ok: true, action: "DROPPED_OUT" });
    }

    if (parsed.data.action === "TRANSFERRED") {
      const result = await shiftStudent({
        student: s,
        fromBatchId: parsed.data.fromBatchId || undefined,
        targetBatchId: parsed.data.toBatchId,
        remark,
        actor,
        effectiveDate,
      });
      return NextResponse.json({
        ok: true,
        action: "TRANSFERRED",
        fromBatchCode: result.from?.batchCode || "",
        toBatchCode: result.to.batchCode,
      });
    }

    const result = await rejoinStudent({
      student: s,
      targetBatchId: parsed.data.toBatchId || undefined,
      remark,
      actor,
      effectiveDate,
    });
    return NextResponse.json({ ok: true, action: "REJOINED", toBatchCode: result.to.batchCode });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    if (error instanceof MovementError) {
      return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: error.status });
    }
    console.error("[students/movement:post]", message);
    return NextResponse.json({ error: "Unable to save movement." }, { status: 500 });
  }
}
