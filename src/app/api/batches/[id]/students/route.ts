import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import {
  addStudentsToBatch,
  batchMembershipFilter,
  removeStudentsFromSpecificBatch,
} from "@/lib/academics/student-batches";
import Batch from "@/models/Batch";
import Student from "@/models/Student";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };
const bodySchema = z.object({ studentIds: z.array(z.string().trim().min(1)).min(1).max(500) });

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Course families let `DOM`, `DOM-III`, `DOM IX` and
 * `Diploma in Office Management` be treated as related for sorting only.
 * Course code is never used to block an assignment.
 */
function courseFamilyKey(value: unknown): string {
  const tokens = String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  while (tokens.length > 1 && /^([IVX]+|\d+)$/.test(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join(" ");
}

function batchCourseKeys(batch: Record<string, unknown>): Set<string> {
  return new Set(
    [batch.courseCode, batch.courseName]
      .map((value) => courseFamilyKey(value))
      .filter(Boolean)
  );
}

/**
 * GET /api/batches/:id/students
 * Returns every student who is NOT already in this batch. Students from the
 * same course family are sorted first, then everyone else — no course is ever
 * hidden, because any student may be assigned to any batch manually.
 */
export async function GET(request: Request, { params }: Params) {
  try {
    await requirePermission("courses.manage");
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    await connectToDatabase();

    const batch = await Batch.findById(id).lean();
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

    const url = new URL(request.url);
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const limit = Math.min(300, Math.max(20, Number.parseInt(url.searchParams.get("limit") || "200", 10) || 200));

    const membership = batchMembershipFilter(batch);
    const memberIds = await Student.find(membership).select("_id").limit(5000).lean();
    const memberIdSet = new Set(memberIds.map((student) => String(student._id)));

    const filter: Record<string, unknown> = {
      archived: { $ne: true },
      status: { $nin: ["ARCHIVED", "DROPPED_OUT"] },
      ...(memberIdSet.size ? { _id: { $nin: [...memberIdSet].map((value) => new mongoose.Types.ObjectId(value)) } } : {}),
    };
    if (q) {
      const regex = new RegExp(escapeRegex(q), "i");
      filter.$or = [
        { fullName: regex },
        { studentName: regex },
        { applicantName: regex },
        { cleanName: regex },
        { stCode: regex },
        { studentNumber: regex },
        { normalizedStCode: regex },
        { regnNo: regex },
        { primaryPhone: regex },
        { mobileNumber: regex },
        { courseName: regex },
        { courseCode: regex },
      ];
    }

    const students = await Student.find(filter)
      .select("_id fullName studentName cleanName stCode studentNumber normalizedStCode regnNo primaryPhone mobileNumber courseCode courseName course currentCourse batch batchCode batchIds batchCodes status")
      .sort({ cleanName: 1, fullName: 1 })
      .limit(limit)
      .lean();

    const familyKeys = batchCourseKeys(batch as Record<string, unknown>);
    const rows = students.map((student) => {
      const record = student as Record<string, unknown>;
      const inOtherBatch = Boolean(
        String(record.batch ?? "").trim()
        || String(record.batchCode ?? "").trim()
        || (Array.isArray(record.batchIds) && record.batchIds.length)
        || (Array.isArray(record.batchCodes) && record.batchCodes.length)
      );
      const courseKey = courseFamilyKey(record.courseCode || record.courseName || record.course || record.currentCourse);
      const courseMatch = Boolean(courseKey) && familyKeys.has(courseKey);
      return {
        id: String(record._id),
        name: String(record.cleanName || record.fullName || record.studentName || "Name not recorded"),
        stCode: String(record.stCode || record.normalizedStCode || record.studentNumber || record.regnNo || ""),
        mobile: String(record.primaryPhone || record.mobileNumber || ""),
        courseCode: String(record.courseCode || ""),
        courseName: String(record.courseName || record.course || record.currentCourse || ""),
        status: String(record.status || ""),
        inOtherBatch,
        courseMatch,
      };
    });

    rows.sort((a, b) => {
      if (a.courseMatch !== b.courseMatch) return a.courseMatch ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return NextResponse.json({
      batch: { id: String(batch._id), code: String(batch.code || ""), name: String(batch.name || ""), courseCode: String(batch.courseCode || ""), capacity: Number(batch.capacity || 0) },
      available: rows,
      total: rows.length,
      alreadyInBatch: memberIdSet.size,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/students:get]", message);
    return NextResponse.json({ error: "Unable to load available students." }, { status: 500 });
  }
}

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
    if (!["PLANNED", "ACTIVE"].includes(String(batch.status))) {
      return NextResponse.json({ error: "Only Planned/Active batches can receive students.", code: "BATCH_NOT_OPEN" }, { status: 409 });
    }

    const result = await addStudentsToBatch({
      studentIds: parsed.data.studentIds,
      batch,
      actorId: actor.id,
    });

    if (!result.ok) {
      const status = result.code === "ALREADY_ASSIGNED" || result.code === "CAPACITY" ? 409 : 404;
      return NextResponse.json({ ok: false, error: result.message, code: result.code, ...(result.details || {}) }, { status });
    }

    return NextResponse.json({
      ok: true,
      assigned: result.added,
      skipped: result.skipped,
      skippedIds: result.skippedIds,
      remaining: result.remaining,
      assignedCount: result.assignedCount,
      batchCode: batch.code,
      batchName: batch.name,
      note: result.skipped ? `${result.skipped} student(s) were already in this batch and were skipped.` : undefined,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/students:post]", message, error);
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

    // IMPORTANT: remove batch membership only. NEVER delete student, fee,
    // attendance or enrollment records.
    const result = await removeStudentsFromSpecificBatch({
      batch,
      studentIds: parsed.data.studentIds,
      actorId: actor.id,
    });

    return NextResponse.json({
      ok: true,
      removed: result.removed,
      note: "Batch membership removed only; student/fee/attendance/history records preserved.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/students:delete]", message);
    return NextResponse.json({ error: "Unable to remove students from batch." }, { status: 500 });
  }
}
