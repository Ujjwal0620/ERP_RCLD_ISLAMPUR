import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import Enrollment from "@/models/Enrollment";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };
const bodySchema = z.object({ studentIds: z.array(z.string().trim().min(1)).min(1).max(500) });

export async function POST(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("students.update");
    await requirePermission("courses.manage");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    await connectToDatabase();
    const batch = await Batch.findById(id).lean();
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    if (!["PLANNED", "ACTIVE"].includes(String(batch.status))) return NextResponse.json({ error: "Only Planned/Active batches can receive students." }, { status: 409 });

    const batchName = String(batch.name || batch.code || "").trim();
    const batchCode = String(batch.code || "").trim();
    const students = await Student.find({ _id: { $in: parsed.data.studentIds } }).select("_id batch batchCode batchCodes batchIds courseCode courseName course currentCourse").lean();
    if (students.length !== parsed.data.studentIds.length) return NextResponse.json({ error: "Some selected students were not found." }, { status: 404 });

    const alreadyInThisBatch = students.filter((s) => {
      const r = s as Record<string, unknown>;
      const legacy = String(r.batch || "").trim();
      const codes = Array.isArray(r.batchCodes) ? (r.batchCodes as unknown[]).map(String) : [];
      const ids = Array.isArray(r.batchIds) ? (r.batchIds as unknown[]).map(String) : [];
      return legacy === batchName || legacy === batchCode || codes.includes(batchCode) || codes.includes(batchName) || ids.includes(String(batch._id));
    });
    if (alreadyInThisBatch.length) return NextResponse.json({ error: `${alreadyInThisBatch.length} selected student(s) are already in this batch.` }, { status: 409 });

    const batchCourse = String(batch.courseCode || "").trim().toUpperCase();
    if (batchCourse) {
      const mismatched = students.filter((s) => {
        const sc = String((s as Record<string, unknown>).courseCode || (s as Record<string, unknown>).courseName || (s as Record<string, unknown>).course || (s as Record<string, unknown>).currentCourse || "").trim().toUpperCase();
        return sc && sc !== batchCourse;
      });
      if (mismatched.length) return NextResponse.json({ error: `Course mismatch: ${mismatched.length} selected student(s) do not match batch course ${batchCourse}.` }, { status: 409 });
    }

    const namesCodes = [batchName, batchCode].filter(Boolean);
    const [countByName, countByEnrollment] = await Promise.all([
      Student.countDocuments({ $or: [{ batch: { $in: namesCodes } }, { batchCodes: { $in: namesCodes } }, { batchIds: batch._id }] }).catch(() => 0),
      Batch.db.collection("enrollments").countDocuments({ batchId: batch._id }).catch(() => 0),
    ]);
    const currentCount = Math.max(Number(countByName || 0), Number(countByEnrollment || 0));
    const capacity = Number(batch.capacity || 0);
    if (capacity > 0 && currentCount + students.length > capacity) {
      return NextResponse.json({ error: `Not enough seats. Remaining: ${Math.max(0, capacity - currentCount)}.` }, { status: 409 });
    }

    const result = await Student.updateMany(
      { _id: { $in: parsed.data.studentIds } },
      { $set: { batch: batchName, batchCode, updatedBy: actor.id }, $addToSet: { batchIds: batch._id, batchCodes: { $each: [batchCode, batchName].filter(Boolean) } } }
    );
    await Enrollment.updateMany({ studentId: { $in: parsed.data.studentIds }, status: "ACTIVE" }, { $set: { batchId: batch._id, batchNameSnapshot: batchName } }).catch(() => null);
    return NextResponse.json({ ok: true, assigned: result.modifiedCount });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/students:post]", message);
    return NextResponse.json({ error: "Unable to assign students." }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("students.update");
    await requirePermission("courses.manage");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    await connectToDatabase();
    const batch = await Batch.findById(id).lean();
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    const batchName = String(batch.name || batch.code || "").trim();
    const batchCode = String(batch.code || "").trim();

    // IMPORTANT: remove batch membership only. NEVER delete student, fees, attendance, or enrollment records.
    const students = await Student.find({ _id: { $in: parsed.data.studentIds } }).select("_id batch batchCode batchCodes batchIds").lean();
    let modified = 0;
    for (const s of students) {
      const r = s as Record<string, unknown>;
      const codes = Array.isArray(r.batchCodes) ? (r.batchCodes as unknown[]).map(String).filter((c) => c && c !== batchCode && c !== batchName) : [];
      const ids = Array.isArray(r.batchIds) ? (r.batchIds as unknown[]).map(String).filter((x) => x !== String(batch._id)) : [];
      const legacy = String(r.batch || "").trim();
      const legacyCode = String(r.batchCode || "").trim();
      const nextLegacy = (legacy === batchName || legacy === batchCode) ? (codes[codes.length - 1] || "") : legacy;
      const nextLegacyCode = (legacyCode === batchCode) ? (codes.find((c) => c !== batchName) || "") : legacyCode;
      await Student.updateOne({ _id: s._id }, { $set: { batch: nextLegacy, batchCode: nextLegacyCode, batchCodes: codes, batchIds: ids, updatedBy: actor.id } });
      modified += 1;
    }

    await Enrollment.updateMany({ studentId: { $in: parsed.data.studentIds }, batchId: batch._id }, { $set: { batchId: undefined, batchNameSnapshot: "" } }).catch(() => null);
    return NextResponse.json({ ok: true, removed: modified, note: "Batch membership removed only; student/fee records preserved." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/students:delete]", message);
    return NextResponse.json({ error: "Unable to remove students from batch." }, { status: 500 });
  }
}
