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
  schedule: z.array(slotSchema).max(100).optional().default([]),
});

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
    // Count students assigned by batch name/code snapshot stored on Student.batch (legacy-friendly) and by enrollment batchId.
    const batchIds = batches.map((b) => b._id);
    const names = batches.map((b) => String(b.name || "").trim()).filter(Boolean);
    const codes = batches.map((b) => String(b.code || "").trim()).filter(Boolean);
    const [studentCounts, enrollmentCounts] = await Promise.all([
      Student.aggregate([
        { $match: { batch: { $in: [...new Set([...names, ...codes])] } } },
        { $group: { _id: "$batch", count: { $sum: 1 } } },
      ]).catch(() => []),
      // Enrollment may not have batchId populated historically; safe read.
      Batch.db.collection("enrollments").aggregate([
        { $match: { batchId: { $in: batchIds } } },
        { $group: { _id: "$batchId", count: { $sum: 1 } } },
      ]).toArray().catch(() => []),
    ]);
    const byName = new Map<string, number>();
    for (const row of studentCounts as Array<{ _id: string; count: number }>) byName.set(String(row._id), Number(row.count || 0));
    const byId = new Map<string, number>();
    for (const row of enrollmentCounts as Array<{ _id: unknown; count: number }>) byId.set(String(row._id), Number(row.count || 0));

    return NextResponse.json({
      items: batches.map((b) => {
        const nameKey = String(b.name || "").trim();
        const codeKey = String(b.code || "").trim();
        const students = byId.get(String(b._id)) ?? byName.get(nameKey) ?? byName.get(codeKey) ?? 0;
        return {
          id: String(b._id),
          code: b.code,
          name: b.name,
          courseId: b.courseId ? String(b.courseId) : "",
          courseCode: b.courseCode || "",
          courseName: b.courseName || "",
          facultyId: b.facultyId ? String(b.facultyId) : "",
          facultyName: b.facultyName || "",
          startDate: b.startDate ? new Date(b.startDate).toISOString().slice(0, 10) : "",
          endDate: b.endDate ? new Date(b.endDate).toISOString().slice(0, 10) : "",
          capacity: Number(b.capacity || 0),
          status: b.status,
          room: b.room || "",
          notes: b.notes || "",
          schedule: Array.isArray(b.schedule) ? b.schedule : [],
          active: b.active !== false,
          students,
          createdAt: b.createdAt,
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
    if (!parsed.success) return NextResponse.json({ error: "Invalid batch data.", issues: parsed.error.flatten() }, { status: 400 });
    await connectToDatabase();

    const data = parsed.data;
    let code = data.code.trim().toUpperCase();
    if (!code) {
      // Auto-generate a unique batch code (never fail on empty/duplicate user input).
      const base = (data.courseCode || data.name || "BATCH")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 18) || "BATCH";
      for (let i = 0; i < 50; i++) {
        const suffix = Math.random().toString(36).toUpperCase().slice(2, 6);
        const candidate = `${base}-${suffix}`.slice(0, 40);
        const exists = await Batch.findOne({ code: candidate }).select("_id").lean();
        if (!exists) { code = candidate; break; }
      }
      if (!code) code = `BATCH-${Date.now().toString(36).toUpperCase()}`.slice(0, 40);
    } else {
      const existing = await Batch.findOne({ code }).select("_id").lean();
      if (existing) {
        // Make duplicate explicit but also offer-safe resolution by auto-suffixing.
        let unique = code;
        for (let i = 2; i < 200; i++) {
          const candidate = `${code}-${i}`.slice(0, 40);
          const exists = await Batch.findOne({ code: candidate }).select("_id").lean();
          if (!exists) { unique = candidate; break; }
        }
        if (unique === code) return NextResponse.json({ error: "Batch code already exists. Please use a different code." }, { status: 409 });
        code = unique;
      }
    }

    let courseId = undefined as undefined | import("mongoose").Types.ObjectId;
    let courseName = "";
    let courseCode = data.courseCode.trim().toUpperCase();
    if (courseCode) {
      const course = await Course.findOne({ code: courseCode }).select("_id code name active").lean();
      if (!course) return NextResponse.json({ error: "Selected course was not found." }, { status: 400 });
      courseId = course._id as import("mongoose").Types.ObjectId;
      courseCode = String(course.code);
      courseName = String(course.name || "");
    }

    let facultyId = undefined as undefined | import("mongoose").Types.ObjectId;
    let facultyName = "";
    if (data.facultyId) {
      const emp = await Employee.findById(data.facultyId).select("_id fullName status").lean();
      if (!emp) return NextResponse.json({ error: "Selected faculty was not found." }, { status: 400 });
      facultyId = emp._id as import("mongoose").Types.ObjectId;
      facultyName = String((emp as { fullName?: string }).fullName || "");
    }

    const startDate = data.startDate ? new Date(data.startDate) : null;
    const endDate = data.endDate ? new Date(data.endDate) : null;
    if (startDate && endDate && endDate < startDate) return NextResponse.json({ error: "End date cannot be before start date." }, { status: 400 });

    // Prevent double-booking of the same timetable cell (day+time+workArea) across active batches.
    const normalizedSlots = data.schedule.map((s) => ({ ...s, room: s.room || "", note: s.note || "", workArea: s.workArea || "", series: s.series || "" }));
    const slotKeys = normalizedSlots
      .filter((s) => s.day && s.startTime && s.workArea)
      .map((s) => `${s.day.trim().toLowerCase()}__${s.startTime.trim().toLowerCase()}__${s.workArea.trim().toLowerCase()}`);
    const dup = slotKeys.find((k, i) => slotKeys.indexOf(k) !== i);
    if (dup) return NextResponse.json({ error: "Duplicate slot selection in batch schedule." }, { status: 400 });
    if (slotKeys.length) {
      const others = await Batch.find({ active: { $ne: false }, status: { $ne: "CANCELLED" } }).select("code name schedule").lean();
      for (const other of others) {
        for (const s of (Array.isArray(other.schedule) ? other.schedule : []) as Array<Record<string, unknown>>) {
          const k = `${String(s.day||"").trim().toLowerCase()}__${String(s.startTime||"").trim().toLowerCase()}__${String(s.workArea||"").trim().toLowerCase()}`;
          if (slotKeys.includes(k) && String(s.workArea||"").trim()) {
            return NextResponse.json({ error: `Slot already occupied (${String(s.day||"")} ${String(s.startTime||"")} ${String(s.workArea||"")}) by ${String(other.code||"")}.` }, { status: 409 });
          }
        }
      }
    }

    let batchId = "";
    let finalCode = code;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const created = await Batch.create({
          code: finalCode,
          name: data.name,
          courseId,
          courseCode,
          courseName,
          facultyId,
          facultyName,
          startDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate : null,
          endDate: endDate && !Number.isNaN(endDate.getTime()) ? endDate : null,
          capacity: data.capacity,
          status: data.status,
          room: data.room,
          notes: data.notes,
          schedule: normalizedSlots,
          active: data.status !== "CANCELLED",
          createdBy: actor.id,
          updatedBy: actor.id,
        });
        batchId = String(created._id);
        break;
      } catch (e) {
        const anyErr = e as { code?: number; keyPattern?: Record<string, unknown> };
        if (anyErr?.code === 11000 && anyErr.keyPattern?.code) {
          finalCode = `${code}-${Math.random().toString(36).toUpperCase().slice(2, 6)}`.slice(0, 40);
          continue;
        }
        throw e;
      }
    }
    if (!batchId) return NextResponse.json({ error: "Could not generate a unique batch code. Please try again." }, { status: 409 });

    return NextResponse.json({ ok: true, id: batchId, code: finalCode }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    const anyErr = error as { code?: number; keyPattern?: Record<string, unknown>; name?: string };
    if (anyErr?.code === 11000) {
      const field = Object.keys(anyErr.keyPattern || {})[0] || "field";
      return NextResponse.json({ error: `Duplicate value: ${field} already exists. Please change ${field} and try again.` }, { status: 409 });
    }
    if (anyErr?.name === "CastError" || anyErr?.name === "ValidationError") {
      return NextResponse.json({ error: `Invalid batch data: ${message || "validation failed"}` }, { status: 400 });
    }
    console.error("[batches/create]", message, error);
    return NextResponse.json({ error: message || "Unable to create batch." }, { status: 500 });
  }
}
