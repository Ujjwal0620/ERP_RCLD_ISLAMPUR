import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import Enrollment from "@/models/Enrollment";
import StudentAttendance from "@/models/StudentAttendance";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };

const recordSchema = z.object({
  studentId: z.string().trim().min(1),
  status: z.enum(["PRESENT", "ABSENT", "LEAVE", "LATE"]),
  remark: z.string().trim().max(300).optional().default(""),
});

const postSchema = z.object({
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  subject: z.string().trim().max(160).optional().default(""),
  sessionNote: z.string().trim().max(500).optional().default(""),
  records: z.array(recordSchema).max(1000),
});

async function getBatchStudents(batchId: string) {
  const batch = await Batch.findById(batchId).lean();
  if (!batch) return { batch: null, students: [] as Record<string, unknown>[] };
  const names = [String(batch.name || "").trim(), String(batch.code || "").trim()].filter(Boolean);
  const enrollmentStudentIds = await Enrollment.find({ $or: [{ batchId: batch._id }, { batchNameSnapshot: { $in: names } }] }).select("studentId").lean().catch(() => []);
  const students = await Student.find({
    $or: [{ batch: { $in: names } }, { batchCode: { $in: names } }, { batchCodes: { $in: names } }, { batchIds: batch._id }, { _id: { $in: enrollmentStudentIds.map((e) => e.studentId) } }]
  }).select("_id fullName studentName stCode studentNumber enrollmentNo regnNo primaryPhone mobileNumber studentMobile courseCode courseName status").sort({ fullName: 1, studentName: 1 }).lean();
  return { batch, students: students as unknown as Record<string, unknown>[] };
}

export async function GET(request: Request, { params }: Params) {
  try {
    await requirePermission("courses.manage");
    const { id } = await params;
    const url = new URL(request.url);
    const date = (url.searchParams.get("date") || "").trim();
    await connectToDatabase();
    const { batch, students } = await getBatchStudents(id);
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

    const attendance = date
      ? await StudentAttendance.findOne({ batchId: batch._id, date }).lean()
      : await StudentAttendance.findOne({ batchId: batch._id }).sort({ date: -1 }).lean();

    const byStudent = new Map<string, { status: string; remark: string }>();
    for (const r of ((attendance as Record<string, unknown> | null)?.records as Array<Record<string, unknown>> | undefined) || []) {
      byStudent.set(String(r.studentId), { status: String(r.status || "PRESENT"), remark: String(r.remark || "") });
    }

    return NextResponse.json({
      batch: { id: String(batch._id), code: batch.code, name: batch.name },
      date: String((attendance as Record<string, unknown> | null)?.date || date || new Date().toISOString().slice(0, 10)),
      subject: String((attendance as Record<string, unknown> | null)?.subject || ""),
      sessionNote: String((attendance as Record<string, unknown> | null)?.sessionNote || ""),
      students: students.map((s) => {
        const sid = String(s._id);
        const prev = byStudent.get(sid);
        return {
          id: sid,
          name: String(s.fullName || s.studentName || ""),
          stCode: String(s.stCode || s.studentNumber || s.enrollmentNo || s.regnNo || ""),
          mobile: String(s.primaryPhone || s.mobileNumber || s.studentMobile || ""),
          course: String(s.courseCode || s.courseName || ""),
          status: prev?.status || "",
          remark: prev?.remark || "",
        };
      }),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/attendance:get]", message);
    return NextResponse.json({ error: "Unable to load attendance." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("courses.manage");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid attendance data." }, { status: 400 });
    await connectToDatabase();
    const batch = await Batch.findById(id).select("_id code name").lean();
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

    // Validate students belong to batch (safety)
    const { students } = await getBatchStudents(id);
    const allowed = new Set(students.map((s) => String(s._id)));
    const records = parsed.data.records.filter((r) => allowed.has(r.studentId));

    const doc = await StudentAttendance.findOneAndUpdate(
      { batchId: batch._id, date: parsed.data.date, subject: parsed.data.subject || "" },
      {
        $set: {
          batchCode: String(batch.code || ""),
          batchName: String(batch.name || ""),
          date: parsed.data.date,
          subject: parsed.data.subject || "",
          sessionNote: parsed.data.sessionNote || "",
          records,
          updatedBy: actor.id,
        },
        $setOnInsert: { createdBy: actor.id },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return NextResponse.json({ ok: true, id: String(doc._id), saved: records.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/attendance:post]", message);
    return NextResponse.json({ error: "Unable to save attendance." }, { status: 500 });
  }
}
