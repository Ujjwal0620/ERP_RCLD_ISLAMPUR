import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Student from "@/models/Student";
import StudentContactLog from "@/models/StudentContactLog";
import mongoose from "mongoose";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };
const schema = z.object({
  remark: z.string().trim().max(1000).optional().default(""),
  callingRemark: z.string().trim().max(1000).optional().default(""),
  type: z.enum(["CALL", "REMARK", "FOLLOW_UP"]).optional().default("CALL"),
  batchId: z.string().trim().optional().default(""),
});

async function findStudent(id: string) {
  if (mongoose.isValidObjectId(id)) {
    const s = await Student.findById(id).select("_id").lean();
    if (s) return s;
  }
  return Student.findOne({ $or: [{ stCode: id }, { normalizedStCode: id }, { studentNumber: id }, { regnNo: id }] }).select("_id").lean();
}

export async function GET(_req: Request, { params }: Params) {
  try {
    await requirePermission("students.read");
    const { id } = await params;
    await connectToDatabase();
    const student = await findStudent(id);
    if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    const items = await StudentContactLog.find({ studentId: student._id }).sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({ items: items.map((i) => ({ id: String(i._id), type: i.type, remark: i.remark || "", callingRemark: i.callingRemark || "", createdAt: i.createdAt, createdByName: i.createdByName || "" })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    return NextResponse.json({ error: "Unable to load contact logs." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("students.update");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid data." }, { status: 400 });
    await connectToDatabase();
    const student = await findStudent(id);
    if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    const doc = await StudentContactLog.create({
      studentId: student._id,
      batchId: parsed.data.batchId && mongoose.isValidObjectId(parsed.data.batchId) ? parsed.data.batchId : undefined,
      type: parsed.data.type,
      remark: parsed.data.remark || "",
      callingRemark: parsed.data.callingRemark || "",
      createdBy: actor.id,
      createdByName: (actor as { name?: string }).name || "",
    });
    return NextResponse.json({ ok: true, id: String(doc._id) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    return NextResponse.json({ error: "Unable to save contact log." }, { status: 500 });
  }
}
