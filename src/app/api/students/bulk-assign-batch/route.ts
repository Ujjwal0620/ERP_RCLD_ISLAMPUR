import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import Enrollment from "@/models/Enrollment";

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
      .select("code name courseCode courseName capacity status startDate endDate schedule facultyName")
      .sort({ status: 1, createdAt: -1 }).lean();

    const namesCodes = batches.flatMap((b) => [String(b.name || "").trim(), String(b.code || "").trim()]).filter(Boolean);
    const batchIds = batches.map((b) => b._id);
    const [studentCounts, enrollmentCounts] = await Promise.all([
      Student.aggregate([
        { $match: { $or: [{ batch: { $in: [...new Set(namesCodes)] } }, { batchCode: { $in: [...new Set(namesCodes)] } }, { batchCodes: { $in: [...new Set(namesCodes)] } }, { batchIds: { $in: batchIds } }] } },
        { $project: { keys: { $setUnion: [
          { $cond: [{ $isArray: "$batchCodes" }, "$batchCodes", []] },
          { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$batch", ""] } }, 0] }, ["$batch"], []] },
          { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$batchCode", ""] } }, 0] }, ["$batchCode"], []] }
        ] } } },
        { $unwind: "$keys" },
        { $group: { _id: "$keys", count: { $sum: 1 } } }
      ]).catch(() => []),
      Batch.db.collection("enrollments").aggregate([{ $match: { batchId: { $in: batchIds } } }, { $group: { _id: "$batchId", count: { $sum: 1 } } }]).toArray().catch(() => []),
    ]);
    const byName = new Map<string, number>();
    for (const r of studentCounts as Array<{ _id: string; count: number }>) byName.set(String(r._id), Number(r.count || 0));
    const byId = new Map<string, number>();
    for (const r of enrollmentCounts as Array<{ _id: unknown; count: number }>) byId.set(String(r._id), Number(r.count || 0));

    const items = batches
      .filter((b) => {
        const status = String(b.status || "").toUpperCase();
        return status === "PLANNED" || status === "ACTIVE" || status === "" ;
      })
      .map((b) => {
      const nameKey = String(b.name || "").trim();
      const codeKey = String(b.code || "").trim();
      const assignedCount = Math.max(byId.get(String(b._id)) ?? 0, byName.get(nameKey) ?? 0, byName.get(codeKey) ?? 0);
      const capacity = Number(b.capacity || 0);
      const remaining = capacity > 0 ? Math.max(0, capacity - assignedCount) : null;
      const status = String(b.status || "PLANNED").toUpperCase();
      return {
        id: String(b._id),
        batchCode: String(b.code || ""),
        name: String(b.name || ""),
        courseCode: String(b.courseCode || ""),
        courseName: String(b.courseName || ""),
        capacity,
        assignedCount,
        remaining,
        available: (status === "PLANNED" || status === "ACTIVE" || status === "") && (remaining === null || remaining > 0),
        status,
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
    if (!["PLANNED", "ACTIVE"].includes(String(batch.status))) return NextResponse.json({ error: "Only Draft/Planned or Active batches can receive students." }, { status: 409 });

    const students = await Student.find({ _id: { $in: parsed.data.studentIds } }).select("_id batch courseCode courseName course currentCourse fullName studentName").lean();
    if (students.length !== parsed.data.studentIds.length) return NextResponse.json({ error: "Some selected students were not found." }, { status: 404 });

    // Multi-batch support (additive): allow assignment to an additional batch,
    // but reject if student is already in THIS same batch.
    const batchName = String(batch.name || batch.code || "").trim();
    const batchCode = String(batch.code || "").trim();
    const alreadyInThisBatch = students.filter((s) => {
      const r = s as Record<string, unknown>;
      const legacy = String(r.batch || "").trim();
      const codes = Array.isArray(r.batchCodes) ? (r.batchCodes as unknown[]).map(String) : [];
      const ids = Array.isArray(r.batchIds) ? (r.batchIds as unknown[]).map(String) : [];
      return legacy === batchName || legacy === batchCode || codes.includes(batchCode) || codes.includes(batchName) || ids.includes(String(batch._id));
    });
    if (alreadyInThisBatch.length) return NextResponse.json({ error: `${alreadyInThisBatch.length} selected student(s) are already assigned to this batch.` }, { status: 409 });

    // Course restriction intentionally removed: any student can be assigned to any batch (per admin decision).
    // (We still keep batch existence/capacity/same-batch duplicate checks.)

    // capacity check using same logic as GET
    const namesCodes = [String(batch.name || "").trim(), String(batch.code || "").trim()].filter(Boolean);
    const [countByName, countByEnrollment] = await Promise.all([
      Student.countDocuments({ $or: [{ batch: { $in: namesCodes } }, { batchCode: { $in: namesCodes } }, { batchCodes: { $in: namesCodes } }, { batchIds: batch._id }] }).catch(() => 0),
      Batch.db.collection("enrollments").countDocuments({ batchId: batch._id }).catch(() => 0),
    ]);
    const currentCount = Math.max(Number(countByName || 0), Number(countByEnrollment || 0));
    const capacity = Number(batch.capacity || 0);
    if (capacity > 0 && currentCount + students.length > capacity) {
      return NextResponse.json({ error: `Not enough seats. Remaining: ${Math.max(0, capacity - currentCount)}.` }, { status: 409 });
    }

    // Multi-batch additive assignment:
    // - keep legacy `batch`/`batchCode` as the latest assigned batch (backward compat)
    // - add to `batchIds`/`batchCodes` arrays without removing existing memberships
    const result = await Student.updateMany(
      { _id: { $in: parsed.data.studentIds } },
      {
        $set: { batch: batchName, batchCode, updatedBy: actor.id },
        $addToSet: { batchIds: batch._id, batchCodes: { $each: [batchCode, batchName].filter(Boolean) } },
      }
    );

    // Sync active enrollments' batch snapshot if they exist (additive/safe)
    await Enrollment.updateMany(
      { studentId: { $in: parsed.data.studentIds }, status: "ACTIVE" },
      { $set: { batchId: batch._id, batchNameSnapshot: batchName } }
    ).catch(() => null);

    return NextResponse.json({ ok: true, assigned: result.modifiedCount, batchCode: batch.code, batchName: batch.name });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[students/bulk-assign-batch:post]", message);
    return NextResponse.json({ error: "Unable to assign students to batch." }, { status: 500 });
  }
}
