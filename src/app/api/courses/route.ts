import { NextResponse } from "next/server";
import { z } from "zod";
import type { FilterQuery } from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Course, { type CourseDocument } from "@/models/Course";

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

export async function GET(request: Request) {
  try {
    await requirePermission("courses.read");
    await connectToDatabase();
    const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 80);
    const filter: FilterQuery<CourseDocument> = { branchId: "ISLAMPUR" };
    if (q) {
      const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ code: new RegExp(safe, "i") }, { name: new RegExp(safe, "i") }, { aliases: new RegExp(safe, "i") }];
    }
    const courses = await Course.find(filter).sort({ active: -1, code: 1 }).lean();
    return NextResponse.json({ items: courses.map((course) => mapCourse(course as Record<string, unknown>)) });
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
    const rupeesToPaise = (value: number | undefined) => Math.round((value ?? 0) * 100);
    const course = await Course.create({
      code: d.code.toUpperCase(),
      name: d.name,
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
    return NextResponse.json({ ok: true, id: String(course._id) }, { status: 201 });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAUTHENTICATED" || m === "FORBIDDEN") {
      return NextResponse.json({ error: m === "UNAUTHENTICATED" ? "Authentication required." : "Permission denied." }, { status: m === "UNAUTHENTICATED" ? 401 : 403 });
    }
    if ((e as { code?: number })?.code === 11000) return NextResponse.json({ error: "A course with this code already exists." }, { status: 409 });
    return NextResponse.json({ error: "Unable to create course." }, { status: 500 });
  }
}
