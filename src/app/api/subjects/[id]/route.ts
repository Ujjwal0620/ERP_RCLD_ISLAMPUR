import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Course from "@/models/Course";
import Subject from "@/models/Subject";
import CourseContent from "@/models/CourseContent";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function escapeRegex(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

async function findSubject(id: string) {
  if (mongoose.isValidObjectId(id)) {
    const byId = await Subject.findById(id);
    if (byId) return byId;
  }
  return Subject.findOne({ code: decodeURIComponent(id).toUpperCase().trim() });
}

async function subjectReferences(subject: { code: string }) {
  const code = String(subject.code || "").toUpperCase();
  const syllabus = await CourseContent.countDocuments({ branchId: "ISLAMPUR", subjectCode: code });
  return { syllabus, total: syllabus };
}

export async function GET(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.read");
    await connectToDatabase();
    const { id } = await params;
    const subject = await findSubject(id);
    if (!subject) return NextResponse.json({ ok: false, error: "SUBJECT_NOT_FOUND" }, { status: 404 });
    const references = await subjectReferences({ code: String(subject.code || "") });
    return NextResponse.json({ ok: true, subject, references });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SUBJECT_LOAD_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function PUT(request: Request, { params }: Params) {
  return PATCH(request, { params });
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("courses.manage");
    await connectToDatabase();
    const { id } = await params;
    const subject = await findSubject(id);
    if (!subject) return NextResponse.json({ ok: false, error: "SUBJECT_NOT_FOUND" }, { status: 404 });
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const nextCourseCode = typeof body.courseCode === "string" ? body.courseCode.toUpperCase().trim() : String(subject.courseCode || "");
    const nextName = typeof body.name === "string" ? body.name.trim() : String(subject.name || "");
    if (nextCourseCode) {
      const course = await Course.findOne({ code: nextCourseCode, branchId: "ISLAMPUR" }).select("_id").lean();
      if (!course) return NextResponse.json({ ok: false, error: "COURSE_NOT_FOUND" }, { status: 400 });
    }
    const duplicate = await Subject.findOne({
      _id: { $ne: subject._id },
      branchId: "ISLAMPUR",
      courseCode: nextCourseCode,
      name: new RegExp(`^${escapeRegex(nextName)}$`, "i")
    }).select("_id").lean();
    if (duplicate) return NextResponse.json({ ok: false, error: "SUBJECT_NAME_EXISTS_IN_COURSE" }, { status: 409 });
    if (typeof body.name === "string") subject.name = nextName;
    if (typeof body.courseCode === "string") subject.courseCode = nextCourseCode;
    if (typeof body.description === "string") subject.description = body.description;
    if (Array.isArray(body.chapters)) {
      // Preserve existing chapter _ids to keep historical references stable.
      const existing = new Map(((subject.chapters as unknown as Array<Record<string, unknown>>) || []).map((ch) => [String(ch._id || ""), ch]));
      subject.chapters = (body.chapters as Array<Record<string, unknown>>).map((ch, index) => {
        const id = typeof ch._id === "string" ? ch._id : "";
        const prev = id ? existing.get(id) : undefined;
        return {
          ...(prev ? { _id: prev._id } : {}),
          title: String(ch.title ?? prev?.title ?? ""),
          sequence: index + 1,
          description: String(ch.description ?? prev?.description ?? ""),
          topics: Array.isArray(ch.topics) ? ch.topics.map(String) : Array.isArray(prev?.topics) ? (prev?.topics as unknown[]).map(String) : [],
          estimatedHours: Math.max(0, Number(ch.estimatedHours ?? prev?.estimatedHours ?? 0) || 0),
        };
      }) as never;
    }
    if (Array.isArray(body.requiredSkills)) subject.requiredSkills = body.requiredSkills.map(String);
    if (typeof body.active === "boolean") subject.active = body.active;
    subject.updatedBy = new mongoose.Types.ObjectId(actor.id) as never;
    await subject.save();
    return NextResponse.json({ ok: true, subject });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SUBJECT_UPDATE_FAILED";
    if (message.includes("E11000")) return NextResponse.json({ ok: false, error: "SUBJECT_CODE_EXISTS" }, { status: 409 });
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.manage");
    await connectToDatabase();
    const { id } = await params;
    const subject = await findSubject(id);
    if (!subject) return NextResponse.json({ ok: false, error: "SUBJECT_NOT_FOUND" }, { status: 404 });
    const references = await subjectReferences({ code: String(subject.code || "") });
    // Never hard-delete: syllabus/history may reference this subject.
    if (!subject.active) return NextResponse.json({ ok: true, archived: true, alreadyArchived: true, references });
    subject.active = false;
    await subject.save();
    return NextResponse.json({ ok: true, archived: true, references });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SUBJECT_DELETE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
