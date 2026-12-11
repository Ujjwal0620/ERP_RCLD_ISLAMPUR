import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Course from "@/models/Course";
import Subject from "@/models/Subject";
import CourseContent from "@/models/CourseContent";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const topicSchema = z.object({
  title: z.string().trim().max(200).default(""),
  type: z.enum(["THEORY", "PRACTICAL", "PROJECT"]).default("THEORY"),
  hours: z.number().min(0).max(1000).default(0),
  resources: z.array(z.string().trim().max(400)).max(50).default([])
});

const moduleSchema = z.object({
  title: z.string().trim().max(200).default(""),
  sequence: z.number().int().min(0).default(0),
  description: z.string().max(2000).default(""),
  topics: z.array(topicSchema).max(100).default([])
});

const updateSchema = z.object({
  courseCode: z.string().trim().min(1).max(40).optional(),
  subjectCode: z.string().trim().max(40).optional(),
  title: z.string().trim().min(2).max(200).optional(),
  term: z.string().trim().max(80).optional(),
  description: z.string().max(2000).optional(),
  modules: z.array(moduleSchema).max(100).optional(),
  active: z.boolean().optional()
});

async function findContent(id: string) {
  if (mongoose.isValidObjectId(id)) {
    const byId = await CourseContent.findById(id);
    if (byId) return byId;
  }
  return null;
}

export async function GET(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.read");
    await connectToDatabase();
    const { id } = await params;
    const content = await findContent(id);
    if (!content) return NextResponse.json({ ok: false, error: "CONTENT_NOT_FOUND" }, { status: 404 });
    return NextResponse.json({ ok: true, content });
  } catch (error) {
    const message = error instanceof Error ? error.message : "CONTENT_LOAD_FAILED";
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
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ ok: false, error: "INVALID_CONTENT", issues: parsed.error.flatten() }, { status: 400 });
    await connectToDatabase();
    const { id } = await params;
    const content = await findContent(id);
    if (!content) return NextResponse.json({ ok: false, error: "CONTENT_NOT_FOUND" }, { status: 404 });
    const d = parsed.data;
    const nextCourseCode = (d.courseCode ?? content.courseCode).toUpperCase();
    const nextSubjectCode = (d.subjectCode ?? content.subjectCode ?? "").toUpperCase();
    const course = await Course.findOne({ code: nextCourseCode, branchId: "ISLAMPUR" }).select("_id").lean();
    if (!course) return NextResponse.json({ ok: false, error: "COURSE_NOT_FOUND" }, { status: 400 });
    if (nextSubjectCode) {
      const subject = await Subject.findOne({ code: nextSubjectCode, branchId: "ISLAMPUR" }).select("_id courseCode").lean();
      if (!subject) return NextResponse.json({ ok: false, error: "SUBJECT_NOT_FOUND" }, { status: 400 });
      const subjectCourse = String((subject as Record<string, unknown>).courseCode || "").toUpperCase();
      if (subjectCourse && subjectCourse !== nextCourseCode) {
        return NextResponse.json({ ok: false, error: "SUBJECT_COURSE_MISMATCH" }, { status: 400 });
      }
    }
    if (d.courseCode !== undefined) content.courseCode = nextCourseCode;
    if (d.subjectCode !== undefined) content.subjectCode = nextSubjectCode;
    if (d.title !== undefined) content.title = d.title;
    if (d.term !== undefined) content.term = d.term;
    if (d.description !== undefined) content.description = d.description;
    if (d.modules !== undefined) content.modules = d.modules as never;
    if (d.active !== undefined) content.active = d.active;
    content.updatedBy = new mongoose.Types.ObjectId(actor.id) as never;
    await content.save();
    return NextResponse.json({ ok: true, content });
  } catch (error) {
    const message = error instanceof Error ? error.message : "CONTENT_UPDATE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.manage");
    await connectToDatabase();
    const { id } = await params;
    const content = await findContent(id);
    if (!content) return NextResponse.json({ ok: false, error: "CONTENT_NOT_FOUND" }, { status: 404 });
    // Soft archive only: preserves syllabus history and any future progress references.
    if (!content.active) return NextResponse.json({ ok: true, archived: true, alreadyArchived: true });
    content.active = false;
    await content.save();
    return NextResponse.json({ ok: true, archived: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "CONTENT_DELETE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
