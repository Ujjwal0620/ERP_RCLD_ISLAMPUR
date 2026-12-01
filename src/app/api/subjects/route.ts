import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Subject from "@/models/Subject";

export const runtime = "nodejs";

const chapterSchema = z.object({
  title: z.string().trim().max(180).default(""),
  sequence: z.number().int().min(0).default(0),
  description: z.string().max(2000).default(""),
  topics: z.array(z.string().trim().max(200)).max(60).default([]),
  estimatedHours: z.number().min(0).max(1000).default(0)
});

const createSchema = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(2).max(180),
  courseCode: z.string().trim().max(40).default(""),
  description: z.string().max(2000).default(""),
  chapters: z.array(chapterSchema).max(100).default([]),
  requiredSkills: z.array(z.string().trim().max(80)).max(40).default([]),
  active: z.boolean().default(true)
});

export async function GET(request: Request) {
  try {
    await requirePermission("courses.read");
    await connectToDatabase();
    const params = new URL(request.url).searchParams;
    const courseCode = params.get("courseCode")?.trim().toUpperCase();
    const q = params.get("q")?.trim().slice(0, 80);
    const filter: Record<string, unknown> = { branchId: "ISLAMPUR" };
    if (courseCode) filter.courseCode = courseCode;
    if (q) {
      const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ code: new RegExp(safe, "i") }, { name: new RegExp(safe, "i") }];
    }
    const subjects = await Subject.find(filter).sort({ courseCode: 1, name: 1 }).lean();
    return NextResponse.json({ ok: true, items: subjects });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SUBJECTS_LOAD_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("courses.manage");
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ ok: false, error: "INVALID_SUBJECT", issues: parsed.error.flatten() }, { status: 400 });
    await connectToDatabase();
    const d = parsed.data;
    const subject = await Subject.create({
      ...d,
      code: d.code.toUpperCase(),
      courseCode: d.courseCode.toUpperCase(),
      createdBy: actor.id
    });
    return NextResponse.json({ ok: true, id: String(subject._id) }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SUBJECT_CREATE_FAILED";
    if (message.includes("E11000")) return NextResponse.json({ ok: false, error: "SUBJECT_CODE_EXISTS" }, { status: 409 });
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
