import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import CourseContent from "@/models/CourseContent";

export const runtime = "nodejs";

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

const createSchema = z.object({
  courseCode: z.string().trim().min(1).max(40),
  subjectCode: z.string().trim().max(40).default(""),
  title: z.string().trim().min(2).max(200),
  term: z.string().trim().max(80).default(""),
  description: z.string().max(2000).default(""),
  modules: z.array(moduleSchema).max(100).default([]),
  active: z.boolean().default(true)
});

export async function GET(request: Request) {
  try {
    await requirePermission("courses.read");
    await connectToDatabase();
    const params = new URL(request.url).searchParams;
    const courseCode = params.get("courseCode")?.trim().toUpperCase();
    const filter: Record<string, unknown> = { branchId: "ISLAMPUR" };
    if (courseCode) filter.courseCode = courseCode;
    const items = await CourseContent.find(filter).sort({ courseCode: 1, title: 1 }).lean();
    return NextResponse.json({ ok: true, items });
  } catch (error) {
    const message = error instanceof Error ? error.message : "CONTENT_LOAD_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("courses.manage");
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ ok: false, error: "INVALID_CONTENT", issues: parsed.error.flatten() }, { status: 400 });
    await connectToDatabase();
    const d = parsed.data;
    const content = await CourseContent.findOneAndUpdate(
      { courseCode: d.courseCode.toUpperCase(), title: d.title, branchId: "ISLAMPUR" },
      {
        $set: {
          courseCode: d.courseCode.toUpperCase(),
          subjectCode: d.subjectCode.toUpperCase(),
          title: d.title,
          term: d.term,
          description: d.description,
          modules: d.modules,
          active: d.active,
          updatedBy: actor.id
        },
        $setOnInsert: { createdBy: actor.id }
      },
      { new: true, upsert: true, runValidators: true }
    ).lean();
    return NextResponse.json({ ok: true, content });
  } catch (error) {
    const message = error instanceof Error ? error.message : "CONTENT_SAVE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
