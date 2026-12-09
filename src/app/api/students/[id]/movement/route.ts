import { NextResponse } from "next/server";
import { z } from "zod";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Student from "@/models/Student";
import Batch from "@/models/Batch";
import Enrollment from "@/models/Enrollment";
import StudentMovementLog from "@/models/StudentMovementLog";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  action: z.enum(["TRANSFERRED", "DROPPED_OUT", "REJOINED"]),
  fromBatchId: z.string().trim().optional().default(""),
  toBatchId: z.string().trim().optional().default(""),
  remark: z.string().trim().max(1000).optional().default(""),
  effectiveDate: z.string().trim().optional().default(""),
});

async function findStudent(id: string) {
  if (mongoose.isValidObjectId(id)) {
    const s = await Student.findById(id);
    if (s) return s;
  }
  return Student.findOne({ $or: [{ stCode: id }, { normalizedStCode: id }, { studentNumber: id }, { regnNo: id }] });
}

function batchNames(batch: Record<string, unknown> | null) {
  if (!batch) return { id: undefined as unknown, code: "", name: "" };
  return {
    id: batch._id,
    code: String(batch.code || batch.batchCode || "").trim().toUpperCase(),
    name: String(batch.name || batch.code || batch.batchCode || ""),
  };
}

function currentBatchIdOf(student: Record<string, unknown>): string {
  const direct = String(student.batchId ?? "").trim();
  if (mongoose.isValidObjectId(direct)) return direct;
  const list = Array.isArray(student.batchIds) ? (student.batchIds as unknown[]).map(String) : [];
  return list.find((id) => mongoose.isValidObjectId(id)) || "";
}

async function removeFromBatch(student: Record<string, unknown>, batch: Record<string, unknown>, actorId: string) {
  const batchCode = String(batch.code || batch.batchCode || "").trim().toUpperCase();
  const targetId = String(batch._id);
  const ids = Array.isArray(student.batchIds) ? (student.batchIds as unknown[]).map(String) : [];
  const codes = Array.isArray(student.batchCodes) ? (student.batchCodes as unknown[]).map((c) => String(c).trim().toUpperCase()) : [];
  const pointedHere = ids.includes(targetId)
    || String(student.batchId ?? "") === targetId
    || (batchCode && (String(student.batchCode || "").trim().toUpperCase() === batchCode || codes.includes(batchCode)));
  if (!pointedHere) return;

  // Single-batch rule: dropping out removes the only membership. Fees,
  // payments, attendance and enrollment history are untouched.
  await Student.updateOne(
    { _id: student._id },
    { $set: { batch: "", batchCode: "", batchId: null, batchIds: [], batchCodes: [], updatedBy: actorId } }
  );
}

async function addToBatch(student: Record<string, unknown>, batch: Record<string, unknown>, actorId: string) {
  const batchName = String(batch.name || batch.code || "").trim();
  const batchCode = String(batch.code || batch.batchCode || "").trim().toUpperCase();
  // Single-batch rule: replace the membership atomically so a shifted student
  // disappears from the old batch and appears only in the target batch.
  await Student.updateOne({ _id: student._id }, {
    $set: {
      batch: batchName,
      batchCode,
      batchId: batch._id,
      batchIds: [batch._id],
      batchCodes: batchCode ? [batchCode] : [],
      updatedBy: actorId,
    }
  });
  await Enrollment.updateMany({ studentId: student._id, status: "ACTIVE" }, { $set: { batchId: batch._id, batchNameSnapshot: batchName } }).catch(() => null);
}

export async function GET(_req: Request, { params }: Params) {
  try {
    await requirePermission("students.read");
    const { id } = await params;
    await connectToDatabase();
    const student = await findStudent(id);
    if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    const items = await StudentMovementLog.find({ studentId: student._id }).sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({ items: items.map((i) => ({ id: String(i._id), action: i.action, fromBatchCode: i.fromBatchCode || "", fromBatchName: i.fromBatchName || "", toBatchCode: i.toBatchCode || "", toBatchName: i.toBatchName || "", remark: i.remark || "", effectiveDate: i.effectiveDate, createdAt: i.createdAt, createdByName: i.createdByName || "" })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    return NextResponse.json({ error: "Unable to load movement history." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("students.update");
    await requirePermission("courses.manage");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid data." }, { status: 400 });
    await connectToDatabase();

    const student = await findStudent(id);
    if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    const s = student.toObject() as Record<string, unknown>;

    const fromBatch = parsed.data.fromBatchId && mongoose.isValidObjectId(parsed.data.fromBatchId)
      ? await Batch.findById(parsed.data.fromBatchId).lean() as Record<string, unknown> | null
      : null;
    const toBatch = parsed.data.toBatchId && mongoose.isValidObjectId(parsed.data.toBatchId)
      ? await Batch.findById(parsed.data.toBatchId).lean() as Record<string, unknown> | null
      : null;
    // Dropout/rejoin often rely on the stored membership rather than a client
    // supplied id. Resolve the real current batch so detaching is exact.
    const resolvedFromBatch = fromBatch
      || (currentBatchIdOf(s) ? await Batch.findById(currentBatchIdOf(s)).lean() as Record<string, unknown> | null : null);
    const from = batchNames(resolvedFromBatch);
    const to = batchNames(toBatch);
    const effectiveDate = parsed.data.effectiveDate ? new Date(parsed.data.effectiveDate) : new Date();

    if (parsed.data.action === "DROPPED_OUT") {
      if (resolvedFromBatch) await removeFromBatch(s, resolvedFromBatch, actor.id);
      // mark status as dropout but keep all records/fees/history
      await Student.updateOne({ _id: student._id }, { $set: { status: "DROPPED_OUT", archived: false, updatedBy: actor.id } });
    } else if (parsed.data.action === "TRANSFERRED") {
      if (!toBatch) return NextResponse.json({ error: "Target batch is required for transfer." }, { status: 400 });
      if (resolvedFromBatch) await removeFromBatch(s, resolvedFromBatch, actor.id);
      // refresh student snapshot after removal
      const fresh = await Student.findById(student._id).lean() as Record<string, unknown> | null;
      await addToBatch(fresh || s, toBatch, actor.id);
      await Student.updateOne({ _id: student._id }, { $set: { status: "ACTIVE", archived: false, updatedBy: actor.id } });
    } else if (parsed.data.action === "REJOINED") {
      if (!toBatch) return NextResponse.json({ error: "Target batch is required for rejoin." }, { status: 400 });
      const fresh = await Student.findById(student._id).lean() as Record<string, unknown> | null;
      await addToBatch(fresh || s, toBatch, actor.id);
      await Student.updateOne({ _id: student._id }, { $set: { status: "ACTIVE", archived: false, updatedBy: actor.id } });
    }

    await StudentMovementLog.create({
      studentId: student._id,
      action: parsed.data.action,
      fromBatchId: from.id, fromBatchCode: from.code, fromBatchName: from.name,
      toBatchId: to.id, toBatchCode: to.code, toBatchName: to.name,
      remark: parsed.data.remark || "",
      effectiveDate: Number.isNaN(effectiveDate.getTime()) ? new Date() : effectiveDate,
      createdBy: actor.id,
      createdByName: (actor as { name?: string }).name || "",
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[students/movement:post]", message);
    return NextResponse.json({ error: "Unable to save movement." }, { status: 500 });
  }
}
