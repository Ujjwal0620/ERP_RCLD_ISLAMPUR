import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Subject from "@/models/Subject";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

async function findSubject(id: string) {
  if (mongoose.isValidObjectId(id)) {
    const byId = await Subject.findById(id);
    if (byId) return byId;
  }
  return Subject.findOne({ code: id.toUpperCase() });
}

export async function GET(_request: Request, { params }: Params) {
  try {
    await requirePermission("courses.read");
    await connectToDatabase();
    const { id } = await params;
    const subject = await findSubject(id);
    if (!subject) return NextResponse.json({ ok: false, error: "SUBJECT_NOT_FOUND" }, { status: 404 });
    return NextResponse.json({ ok: true, subject });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SUBJECT_LOAD_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const actor = await requirePermission("courses.manage");
    await connectToDatabase();
    const { id } = await params;
    const subject = await findSubject(id);
    if (!subject) return NextResponse.json({ ok: false, error: "SUBJECT_NOT_FOUND" }, { status: 404 });
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    if (typeof body.name === "string") subject.name = body.name;
    if (typeof body.courseCode === "string") subject.courseCode = body.courseCode.toUpperCase();
    if (typeof body.description === "string") subject.description = body.description;
    if (Array.isArray(body.chapters)) subject.chapters = body.chapters as never;
    if (Array.isArray(body.requiredSkills)) subject.requiredSkills = body.requiredSkills.map(String);
    if (typeof body.active === "boolean") subject.active = body.active;
    subject.updatedBy = new mongoose.Types.ObjectId(actor.id) as never;
    await subject.save();
    return NextResponse.json({ ok: true, subject });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SUBJECT_UPDATE_FAILED";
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
    subject.active = false;
    await subject.save();
    return NextResponse.json({ ok: true, archived: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SUBJECT_DELETE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
