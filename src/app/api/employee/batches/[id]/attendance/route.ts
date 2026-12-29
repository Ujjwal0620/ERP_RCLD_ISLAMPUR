import { NextResponse } from "next/server";
import { z } from "zod";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requireUser, type SessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { canEmployeeAccessBatch } from "@/lib/employee/day-batches";
import { batchMembershipFilter, type BatchLike } from "@/lib/academics/student-batches";
import Batch from "@/models/Batch";
import Student from "@/models/Student";
import Employee from "@/models/Employee";
import StudentAttendance from "@/models/StudentAttendance";

export const runtime = "nodejs";

function canAccessBatch(user: { role?: string; employeeId?: string; id?: string; permissions?: string[] }, batch: Record<string, unknown>) {
  return canEmployeeAccessBatch(user, batch);
}

function canManageBatchAttendance(user: { role?: string; permissions?: string[] }) {
  return hasPermission(user as Pick<SessionUser, "role" | "permissions"> | null | undefined, "courses.manage") || hasPermission(user as Pick<SessionUser, "role" | "permissions"> | null | undefined, "attendance.manage_all");
}
function canMarkBatchAttendance(user: { role?: string; permissions?: string[] }) {
  return canManageBatchAttendance(user) || hasPermission(user as Pick<SessionUser, "role" | "permissions"> | null | undefined, "batches.attendance");
}

async function resolveEmployee(user: { employeeId?: string; employeeCode?: string; email?: string }) {
  const direct = String(user.employeeId || "").trim();
  const code = String(user.employeeCode || "").trim().toUpperCase();
  const email = String(user.email || "").trim().toLowerCase();
  const ors: Record<string, unknown>[] = [];
  if (direct && mongoose.isValidObjectId(direct)) ors.push({ _id: direct });
  if (code) ors.push({ employeeId: code });
  if (email) ors.push({ personalEmail: email }, { "portalAccess.loginEmail": email });
  if (!ors.length) return null;
  return Employee.findOne({ $or: ors, isDeleted: { $ne: true } }).select("_id employeeId fullName").lean() as Promise<Record<string, unknown> | null>;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const url = new URL(request.url);
    const date = (url.searchParams.get("date") || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "date=YYYY-MM-DD is required." }, { status: 400 });
    await connectToDatabase();

    const batch = await Batch.findById(id).select("_id code name facultyId facultyIds facultyName createdByEmployeeId createdByUserId schedule").lean() as Record<string, unknown> | null;
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    if (!canAccessBatch(user, batch)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    if (!canMarkBatchAttendance(user)) return NextResponse.json({ error: "Permission denied. Missing batches.attendance." }, { status: 403 });

    const students = await Student.find(batchMembershipFilter(batch as unknown as BatchLike))
      .select("_id stCode fullName studentName primaryPhone mobileNumber studentMobile")
      .sort({ fullName: 1, studentName: 1 }).limit(1000).lean();

    const existing = await StudentAttendance.findOne({ batchId: (batch as Record<string, unknown>)._id, date, subject: "" }).lean() as Record<string, unknown> | null;
    const byId = new Map<string, Record<string, unknown>>();
    for (const r of ((existing?.records as Array<Record<string, unknown>>) || [])) byId.set(String(r.studentId), r);

    const rows = (students as Array<Record<string, unknown>>).map((s) => {
      const prev = byId.get(String(s._id));
      return {
        studentId: String(s._id),
        stCode: String(s.stCode || ""),
        name: String(s.fullName || s.studentName || ""),
        mobile: String(s.primaryPhone || s.mobileNumber || s.studentMobile || ""),
        status: prev?.status || "PRESENT",
        remark: prev?.remark || "",
      };
    });

    return NextResponse.json({ date, rows, saved: Boolean(existing), markedByName: existing?.markedByName || "" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    return NextResponse.json({ error: "Unable to load batch attendance." }, { status: 500 });
  }
}

const postSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  records: z.array(z.object({
    studentId: z.string().min(1),
    status: z.enum(["PRESENT","ABSENT","LATE","LEAVE"]),
    remark: z.string().max(300).optional().default(""),
  })).max(2000),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const body = postSchema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Invalid attendance payload." }, { status: 400 });
    await connectToDatabase();

    const batch = await Batch.findById(id).select("_id code name facultyId facultyIds facultyName createdByEmployeeId createdByUserId schedule").lean() as Record<string, unknown> | null;
    if (!batch) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    if (!canAccessBatch(user, batch)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    if (!canMarkBatchAttendance(user)) return NextResponse.json({ error: "Permission denied. Missing batches.attendance." }, { status: 403 });

    const allowedStudents = await Student.find(batchMembershipFilter(batch as unknown as BatchLike)).select("_id stCode fullName studentName").lean();
    const allowed = new Map((allowedStudents as Array<Record<string, unknown>>).map((s) => [String(s._id), s]));

    const records = body.data.records
      .filter((r) => allowed.has(r.studentId))
      .map((r) => {
        const s = allowed.get(r.studentId)!;
        return { studentId: s._id, stCode: String(s.stCode || ""), name: String(s.fullName || s.studentName || ""), status: r.status, remark: r.remark || "" };
      });

    const emp = await resolveEmployee(user);
    const markedByName = String(emp?.fullName || user.name || user.email || "").trim();
    const markedByEmployeeId = emp?._id && mongoose.isValidObjectId(String(emp._id)) ? new mongoose.Types.ObjectId(String(emp._id)) : null;

    const doc = await StudentAttendance.findOneAndUpdate(
      { batchId: (batch as Record<string, unknown>)._id, date: body.data.date, subject: "" },
      {
        $set: {
          batchCode: String((batch as Record<string, unknown>).code || ""),
          batchName: String((batch as Record<string, unknown>).name || ""),
          date: body.data.date,
          dateIST: body.data.date,
          monthKey: body.data.date.slice(0, 7),
          subject: "",
          records: records.map((r) => ({ studentId: r.studentId, status: r.status, remark: r.remark || "" })),
          updatedBy: user.id,
          markedByUserId: mongoose.isValidObjectId(String(user.id)) ? new mongoose.Types.ObjectId(String(user.id)) : undefined,
          markedByEmployeeId,
          markedByName,
        },
        $setOnInsert: { createdBy: user.id },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return NextResponse.json({ ok: true, saved: records.length, id: String((doc as unknown as Record<string, unknown>)?._id || ""), markedByName });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    return NextResponse.json({ error: "Unable to save batch attendance." }, { status: 500 });
  }
}
