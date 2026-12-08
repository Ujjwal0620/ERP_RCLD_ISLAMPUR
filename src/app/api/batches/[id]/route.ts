import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import Employee from "@/models/Employee";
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
});

const updateSchema = z.object({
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

export async function GET(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.manage");
    const { id } = await params;
    await connectToDatabase();
    const batch = await Batch.findById(id).lean();
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

    const names = [String(batch.name || "").trim(), String(batch.code || "").trim()].filter(Boolean);
    const [studentCount, sampleStudents] = await Promise.all([
      Student.countDocuments({ batch: { $in: names } }).catch(() => 0),
      Student.find({ batch: { $in: names } }).select("fullName studentName stCode studentNumber courseName status batch").sort({ fullName: 1 }).limit(50).lean().catch(() => []),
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
      students: (sampleStudents as Array<Record<string, unknown>>).map((s) => ({
        id: String(s._id),
        name: String(s.fullName || s.studentName || ""),
        stCode: String(s.stCode || s.studentNumber || ""),
        courseName: String(s.courseName || ""),
        status: String(s.status || ""),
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

export async function PATCH(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("courses.manage");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid batch data.", issues: parsed.error.flatten() }, { status: 400 });
    await connectToDatabase();

    const batch = await Batch.findById(id);
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    const data = parsed.data;

    if (data.name !== undefined) batch.name = data.name;
    if (data.capacity !== undefined) batch.capacity = data.capacity;
    if (data.status !== undefined) {
      batch.status = data.status;
      if (data.status === "CANCELLED") batch.active = false;
      if (data.status === "ACTIVE" || data.status === "PLANNED") batch.active = true;
    }
    if (data.room !== undefined) batch.room = data.room;
    if (data.notes !== undefined) batch.notes = data.notes;
    if (data.schedule !== undefined) {
      const normalizedSlots = data.schedule.map((s) => ({ ...s, room: s.room || "", note: s.note || "", workArea: s.workArea || "", series: s.series || "" }));
      const slotKeys = normalizedSlots
        .filter((s) => s.day && s.startTime && s.workArea)
        .map((s) => `${s.day.trim().toLowerCase()}__${s.startTime.trim().toLowerCase()}__${s.workArea.trim().toLowerCase()}`);
      const dup = slotKeys.find((k, i) => slotKeys.indexOf(k) !== i);
      if (dup) return NextResponse.json({ error: "Duplicate slot selection in batch schedule." }, { status: 400 });
      if (slotKeys.length) {
        const others = await Batch.find({ _id: { $ne: batch._id }, active: { $ne: false }, status: { $ne: "CANCELLED" } }).select("code name schedule").lean();
        for (const other of others) {
          for (const s of (Array.isArray(other.schedule) ? other.schedule : []) as Array<Record<string, unknown>>) {
            const k = `${String(s.day||"").trim().toLowerCase()}__${String(s.startTime||"").trim().toLowerCase()}__${String(s.workArea||"").trim().toLowerCase()}`;
            if (slotKeys.includes(k) && String(s.workArea||"").trim()) {
              return NextResponse.json({ error: `Slot already occupied (${String(s.day||"")} ${String(s.startTime||"")} ${String(s.workArea||"")}) by ${String(other.code||"")}.` }, { status: 409 });
            }
          }
        }
      }
      batch.schedule = normalizedSlots as never;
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
        if (!course) return NextResponse.json({ error: "Selected course was not found." }, { status: 400 });
        batch.courseId = course._id as never;
        batch.courseCode = String(course.code);
        batch.courseName = String(course.name || "");
      }
    }

    if (data.facultyId !== undefined) {
      const fid = data.facultyId.trim();
      if (!fid) {
        batch.facultyId = undefined as never;
        batch.facultyName = "";
      } else {
        const emp = await Employee.findById(fid).select("_id fullName").lean();
        if (!emp) return NextResponse.json({ error: "Selected faculty was not found." }, { status: 400 });
        batch.facultyId = emp._id as never;
        batch.facultyName = String((emp as { fullName?: string }).fullName || "");
      }
    }

    const startDate = data.startDate !== undefined ? (data.startDate ? new Date(data.startDate) : null) : batch.startDate;
    const endDate = data.endDate !== undefined ? (data.endDate ? new Date(data.endDate) : null) : batch.endDate;
    if (startDate && endDate && endDate < startDate) return NextResponse.json({ error: "End date cannot be before start date." }, { status: 400 });
    if (data.startDate !== undefined) batch.startDate = startDate as never;
    if (data.endDate !== undefined) batch.endDate = endDate as never;

    batch.updatedBy = actor.id as never;
    await batch.save();
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    const anyErr = error as { code?: number; keyPattern?: Record<string, unknown> };
    if (anyErr?.code === 11000) {
      const field = Object.keys(anyErr.keyPattern || {})[0] || "field";
      return NextResponse.json({ error: `Duplicate value: ${field} already exists.` }, { status: 409 });
    }
    console.error("[batches/update]", message, error);
    return NextResponse.json({ error: message || "Unable to update batch." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("courses.manage");
    const { id } = await params;
    await connectToDatabase();
    const batch = await Batch.findById(id).select("_id name code status active").lean();
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    // Soft-archive only (no data loss). Do not remove student/enrollment/fee/attendance records.
    await Batch.updateOne({ _id: id }, { $set: { active: false, status: "CANCELLED", updatedBy: actor.id } });
    try {
      const { default: AuditLog } = await import("@/models/AuditLog");
      await AuditLog.create({ actorId: actor.id, action: "ARCHIVE", entityType: "Batch", entityId: String(batch._id), summary: `Archived batch ${batch.code} (${batch.name})`, previousValues: { status: batch.status, active: batch.active }, newValues: { status: "CANCELLED", active: false } });
    } catch { /* audit log is best-effort */ }
    return NextResponse.json({ ok: true, archived: true, message: "Batch archived. Student, fee, and enrollment data were not deleted." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/archive]", message);
    return NextResponse.json({ error: "Unable to archive batch." }, { status: 500 });
  }
}
