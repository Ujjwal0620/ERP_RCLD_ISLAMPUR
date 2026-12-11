import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Course from "@/models/Course";
import Subject from "@/models/Subject";
import CourseContent from "@/models/CourseContent";
import Student from "@/models/Student";
import Enrollment from "@/models/Enrollment";
import { invalidateCourseOptions } from "@/lib/course-options";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

async function findCourse(id: string) {
  if (mongoose.isValidObjectId(id)) {
    const byId = await Course.findById(id);
    if (byId) return byId;
  }
  const code = decodeURIComponent(id).toUpperCase().trim();
  return Course.findOne({ $or: [{ code }, { aliases: code }] });
}

const updateSchema = z.object({
  name: z.string().trim().min(2).max(180).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  durationMonths: z.number().int().min(1).max(120).optional(),
  classesPerWeek: z.number().int().min(1).max(7).optional(),
  totalFeeRupees: z.number().nonnegative().nullable().optional(),
  admissionFeeRupees: z.number().nonnegative().optional(),
  registrationFeeRupees: z.number().nonnegative().optional(),
  idCardFeeRupees: z.number().nonnegative().optional(),
  labChargeRupees: z.number().nonnegative().optional(),
  otherChargeRupees: z.number().nonnegative().optional(),
  installmentCount: z.number().int().min(0).max(60).optional(),
  installmentAmountRupees: z.number().nonnegative().optional(),
  durationLabel: z.string().trim().max(80).optional(),
  description: z.string().max(2000).optional(),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  aliases: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  active: z.boolean().optional()
});

function escapeRegex(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

async function courseReferences(course: { _id: unknown; code: string; name: string }) {
  const code = String(course.code || "").toUpperCase();
  const name = String(course.name || "");
  const [subjects, syllabus, students, enrollments] = await Promise.all([
    Subject.countDocuments({ branchId: "ISLAMPUR", courseCode: code }),
    CourseContent.countDocuments({ branchId: "ISLAMPUR", courseCode: code }),
    Student.countDocuments({ $or: [{ courseCode: code }, { course: code }, { courseName: name }] }),
    Enrollment.countDocuments({ $or: [{ courseId: course._id }, { courseNameSnapshot: code }, { courseNameSnapshot: name }] }),
  ]);
  return { subjects, syllabus, students, enrollments, total: subjects + syllabus + students + enrollments };
}

export async function GET(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.read");
    await connectToDatabase();
    const { id } = await params;
    const course = await findCourse(id);
    if (!course) return NextResponse.json({ ok: false, error: "COURSE_NOT_FOUND" }, { status: 404 });
    const code = String(course.code || "").toUpperCase();
    const [subjects, syllabus, references] = await Promise.all([
      Subject.find({ branchId: "ISLAMPUR", courseCode: code }).sort({ name: 1 }).select("code name courseCode active chapters").lean(),
      CourseContent.find({ branchId: "ISLAMPUR", courseCode: code }).sort({ title: 1 }).select("title term subjectCode active modules").lean(),
      courseReferences({ _id: course._id, code, name: String(course.name || "") }),
    ]);
    return NextResponse.json({ ok: true, course, subjects, syllabus, references });
  } catch (error) {
    const message = error instanceof Error ? error.message : "COURSE_LOAD_FAILED";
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
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "INVALID_COURSE", issues: parsed.error.flatten() }, { status: 400 });
    }
    const course = await findCourse(id);
    if (!course) return NextResponse.json({ ok: false, error: "COURSE_NOT_FOUND" }, { status: 404 });
    const d = parsed.data;
    if (d.name !== undefined) {
      const nextName = d.name.trim();
      const dup = await Course.findOne({ _id: { $ne: course._id }, branchId: "ISLAMPUR", name: new RegExp(`^${escapeRegex(nextName)}$`, "i") }).select("_id").lean();
      if (dup) return NextResponse.json({ ok: false, error: "COURSE_NAME_EXISTS" }, { status: 409 });
      course.name = nextName;
    }
    if (d.category !== undefined) course.category = d.category;
    if (d.durationMonths !== undefined) course.durationMonths = d.durationMonths;
    if (d.classesPerWeek !== undefined) course.classesPerWeek = d.classesPerWeek;
    if (d.totalFeeRupees !== undefined) course.totalFeePaise = d.totalFeeRupees === null ? null : Math.round(d.totalFeeRupees * 100);
    if (d.admissionFeeRupees !== undefined) course.admissionFeePaise = Math.round(d.admissionFeeRupees * 100);
    if (d.registrationFeeRupees !== undefined) course.registrationFeePaise = Math.round(d.registrationFeeRupees * 100);
    if (d.idCardFeeRupees !== undefined) course.idCardFeePaise = Math.round(d.idCardFeeRupees * 100);
    if (d.labChargeRupees !== undefined) course.labChargePaise = Math.round(d.labChargeRupees * 100);
    if (d.otherChargeRupees !== undefined) course.otherChargePaise = Math.round(d.otherChargeRupees * 100);
    if (d.installmentCount !== undefined) course.installmentCount = d.installmentCount;
    if (d.installmentAmountRupees !== undefined) course.installmentAmountPaise = Math.round(d.installmentAmountRupees * 100);
    if (d.durationLabel !== undefined) course.durationLabel = d.durationLabel;
    if (d.description !== undefined) course.description = d.description;
    if (d.requiredSkills !== undefined) course.requiredSkills = d.requiredSkills;
    if (d.aliases !== undefined) course.aliases = d.aliases;
    if (d.active !== undefined) course.active = d.active;
    course.updatedBy = new mongoose.Types.ObjectId(actor.id) as never;
    await course.save();
    invalidateCourseOptions();
    return NextResponse.json({ ok: true, course });
  } catch (error) {
    const message = error instanceof Error ? error.message : "COURSE_UPDATE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.manage");
    await connectToDatabase();
    const { id } = await params;
    const course = await findCourse(id);
    if (!course) return NextResponse.json({ ok: false, error: "COURSE_NOT_FOUND" }, { status: 404 });
    const refs = await courseReferences({ _id: course._id, code: String(course.code || ""), name: String(course.name || "") });
    // Never hard-delete: courses are referenced by historical student/enrollment/subject/syllabus records.
    if (!course.active) {
      return NextResponse.json({ ok: true, archived: true, alreadyArchived: true, references: refs });
    }
    course.active = false;
    await course.save();
    invalidateCourseOptions();
    return NextResponse.json({ ok: true, archived: true, references: refs });
  } catch (error) {
    const message = error instanceof Error ? error.message : "COURSE_DELETE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
