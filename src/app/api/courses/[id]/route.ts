import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Course from "@/models/Course";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

async function findCourse(id: string) {
  if (mongoose.isValidObjectId(id)) {
    const byId = await Course.findById(id);
    if (byId) return byId;
  }
  return Course.findOne({ $or: [{ code: id.toUpperCase() }, { aliases: id.toUpperCase() }] });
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

export async function GET(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.read");
    await connectToDatabase();
    const { id } = await params;
    const course = await findCourse(id);
    if (!course) return NextResponse.json({ ok: false, error: "COURSE_NOT_FOUND" }, { status: 404 });
    return NextResponse.json({ ok: true, course });
  } catch (error) {
    const message = error instanceof Error ? error.message : "COURSE_LOAD_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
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
    if (d.name !== undefined) course.name = d.name;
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
    course.active = false;
    await course.save();
    return NextResponse.json({ ok: true, archived: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "COURSE_DELETE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
