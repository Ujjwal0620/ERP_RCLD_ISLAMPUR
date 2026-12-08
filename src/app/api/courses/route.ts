import { NextResponse } from "next/server";
import { z } from "zod";
import type { FilterQuery } from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Course, { type CourseDocument } from "@/models/Course";
import Subject from "@/models/Subject";
import CourseContent from "@/models/CourseContent";
import Student from "@/models/Student";
import Enrollment from "@/models/Enrollment";
import { invalidateCourseOptions } from "@/lib/course-options";

export const runtime = "nodejs";

const createSchema = z.object({
  code: z.string().trim().min(2).max(24).regex(/^[a-zA-Z0-9-]+$/),
  name: z.string().trim().min(2).max(180),
  category: z.string().trim().min(2).max(80),
  durationMonths: z.number().int().min(1).max(120),
  classesPerWeek: z.number().int().min(1).max(7),
  totalFeeRupees: z.number().nonnegative().nullable(),
  admissionFeeRupees: z.number().nonnegative().optional(),
  registrationFeeRupees: z.number().nonnegative().optional(),
  idCardFeeRupees: z.number().nonnegative().optional(),
  labChargeRupees: z.number().nonnegative().optional(),
  otherChargeRupees: z.number().nonnegative().optional(),
  installmentCount: z.number().int().min(0).max(60).optional(),
  installmentAmountRupees: z.number().nonnegative().optional(),
  durationLabel: z.string().trim().max(80).optional(),
  description: z.string().max(2000).optional(),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
  aliases: z.array(z.string().trim().min(1).max(80)).max(30).default([])
});

function mapCourse(c: Record<string, unknown>) {
  const paise = (value: unknown) => (value == null ? null : Number(value) / 100);
  return {
    ...c,
    id: String(c._id),
    feeRupees: paise(c.totalFeePaise),
    admissionFeeRupees: paise(c.admissionFeePaise) ?? 0,
    registrationFeeRupees: paise(c.registrationFeePaise) ?? 0,
    idCardFeeRupees: paise(c.idCardFeePaise) ?? 0,
    labChargeRupees: paise(c.labChargePaise) ?? 0,
    otherChargeRupees: paise(c.otherChargePaise) ?? 0,
    installmentAmountRupees: paise(c.installmentAmountPaise) ?? 0
  };
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: Request) {
  try {
    await requirePermission("courses.read");
    await connectToDatabase();
    const params = new URL(request.url).searchParams;
    const q = params.get("q")?.trim().slice(0, 80);
    const status = (params.get("status") || "all").trim().toLowerCase();
    const includeCounts = params.get("includeCounts") !== "false";
    const filter: FilterQuery<CourseDocument> = { branchId: "ISLAMPUR" };
    if (status === "active") filter.active = true;
    if (status === "archived" || status === "inactive") filter.active = false;
    if (q) {
      const safe = escapeRegex(q);
      filter.$or = [{ code: new RegExp(safe, "i") }, { name: new RegExp(safe, "i") }, { aliases: new RegExp(safe, "i") }];
    }
    const courses = await Course.find(filter).sort({ active: -1, code: 1 }).lean();
    const countsByCode: Record<string, { subjects: number; syllabus: number; students: number; enrollments: number }> = {};
    if (includeCounts && courses.length) {
      const codes = courses.map((c) => String(c.code || "").toUpperCase()).filter(Boolean);
      const [subjects, syllabi, students, enrollments] = await Promise.all([
        Subject.aggregate([{ $match: { branchId: "ISLAMPUR", courseCode: { $in: codes } } }, { $group: { _id: "$courseCode", count: { $sum: 1 } } }]),
        CourseContent.aggregate([{ $match: { branchId: "ISLAMPUR", courseCode: { $in: codes } } }, { $group: { _id: "$courseCode", count: { $sum: 1 } } }]),
        Student.aggregate([{ $match: { $or: [{ courseCode: { $in: codes } }, { course: { $in: codes } }] } }, { $group: { _id: { $toUpper: { $ifNull: ["$courseCode", "$course"] } }, count: { $sum: 1 } } }]),
        Enrollment.aggregate([{ $match: { status: "ACTIVE", courseNameSnapshot: { $in: courses.flatMap((c) => [String(c.code || ""), String(c.name || "")]).filter(Boolean) } } }, { $group: { _id: "$courseNameSnapshot", count: { $sum: 1 } } }]),
      ]);
      const ensure = (code: string) => (countsByCode[code] ??= { subjects: 0, syllabus: 0, students: 0, enrollments: 0 });
      for (const row of subjects as Array<{ _id: string; count: number }>) ensure(String(row._id || "").toUpperCase()).subjects = row.count;
      for (const row of syllabi as Array<{ _id: string; count: number }>) ensure(String(row._id || "").toUpperCase()).syllabus = row.count;
      for (const row of students as Array<{ _id: string; count: number }>) ensure(String(row._id || "").toUpperCase()).students = row.count;
      // enrollment snapshots may store name or code; map back to course code best-effort
      const byName = new Map(courses.map((c) => [String(c.name || "").toLowerCase(), String(c.code || "").toUpperCase()]));
      const byCode = new Map(courses.map((c) => [String(c.code || "").toLowerCase(), String(c.code || "").toUpperCase()]));
      for (const row of enrollments as Array<{ _id: string; count: number }>) {
        const key = String(row._id || "").toLowerCase();
        const code = byCode.get(key) || byName.get(key);
        if (code) ensure(code).enrollments += row.count;
      }
    }
    return NextResponse.json({
      items: courses.map((course) => {
        const mapped = mapCourse(course as Record<string, unknown>);
        const code = String((course as Record<string, unknown>).code || "").toUpperCase();
        return { ...mapped, counts: countsByCode[code] ?? { subjects: 0, syllabus: 0, students: 0, enrollments: 0 } };
      })
    });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return NextResponse.json(
      { error: m === "UNAUTHENTICATED" ? "Authentication required." : m === "FORBIDDEN" ? "Permission denied." : "Unable to load courses." },
      { status: m === "UNAUTHENTICATED" ? 401 : m === "FORBIDDEN" ? 403 : 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("courses.manage");
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid course details.", issues: parsed.error.flatten() }, { status: 400 });
    await connectToDatabase();
    const d = parsed.data;
    const code = d.code.toUpperCase();
    const name = d.name.trim();
    const existing = await Course.findOne({
      branchId: "ISLAMPUR",
      $or: [{ code }, { name: new RegExp(`^${escapeRegex(name)}$`, "i") }]
    }).select("_id code name").lean();
    if (existing) {
      const sameCode = String((existing as Record<string, unknown>).code || "").toUpperCase() === code;
      return NextResponse.json({ error: sameCode ? "A course with this code already exists." : "A course with this name already exists." }, { status: 409 });
    }
    const rupeesToPaise = (value: number | undefined) => Math.round((value ?? 0) * 100);
    const course = await Course.create({
      code,
      name,
      category: d.category,
      durationMonths: d.durationMonths,
      classesPerWeek: d.classesPerWeek,
      totalFeePaise: d.totalFeeRupees === null ? null : Math.round(d.totalFeeRupees * 100),
      admissionFeePaise: rupeesToPaise(d.admissionFeeRupees),
      registrationFeePaise: rupeesToPaise(d.registrationFeeRupees),
      idCardFeePaise: rupeesToPaise(d.idCardFeeRupees),
      labChargePaise: rupeesToPaise(d.labChargeRupees),
      otherChargePaise: rupeesToPaise(d.otherChargeRupees),
      installmentCount: d.installmentCount ?? 0,
      installmentAmountPaise: rupeesToPaise(d.installmentAmountRupees),
      durationLabel: d.durationLabel ?? "",
      description: d.description ?? "",
      requiredSkills: d.requiredSkills,
      aliases: d.aliases,
      createdBy: actor.id
    });
    invalidateCourseOptions();
    return NextResponse.json({ ok: true, id: String(course._id) }, { status: 201 });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAUTHENTICATED" || m === "FORBIDDEN") {
      return NextResponse.json({ error: m === "UNAUTHENTICATED" ? "Authentication required." : "Permission denied." }, { status: m === "UNAUTHENTICATED" ? 401 : 403 });
    }
    if ((e as { code?: number })?.code === 11000) return NextResponse.json({ error: "A course with this code or name already exists." }, { status: 409 });
    return NextResponse.json({ error: "Unable to create course." }, { status: 500 });
  }
}
