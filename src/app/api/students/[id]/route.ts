import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { normalizeStudentRecord } from "@/lib/id-card-data";
import { pickStudentWriteData } from "@/lib/student-write-data";
import Student from "@/models/Student";

export const runtime = "nodejs";

const list = (value: unknown) => Array.isArray(value)
  ? value.map(item => typeof item === "string" ? item.trim() : "").filter(Boolean)
  : typeof value === "string" ? value.split(/[\n,]+/).map(item => item.trim()).filter(Boolean) : [];

async function updateStudent(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission("students.update");
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid student payload." }, { status: 400 });
    const set: Record<string, unknown> = pickStudentWriteData(body);
    if ("gender" in body) {
      const gender = String(body.gender || "UNSPECIFIED").toUpperCase();
      if (!["M", "F", "OTHER", "UNSPECIFIED"].includes(gender)) return NextResponse.json({ error: "Invalid gender." }, { status: 400 });
      set.gender = gender;
    }
    if ("sex" in body && !("gender" in body)) {
      const sex = String(body.sex || "UNSPECIFIED").toUpperCase();
      if (!["M", "F", "OTHER", "UNSPECIFIED"].includes(sex)) return NextResponse.json({ error: "Invalid sex." }, { status: 400 });
      set.sex = sex;
    }
    if ("phoneNumbers" in body) set.phoneNumbers = list(body.phoneNumbers);
    if (!Object.keys(set).length) return NextResponse.json({ error: "No editable fields were provided." }, { status: 400 });
    set.updatedBy = new mongoose.Types.ObjectId(actor.id);
    await connectToDatabase();
    const updated = await Student.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true }).lean();
    if (!updated) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    return NextResponse.json({ student: normalizeStudentRecord(updated as Record<string, unknown>) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to update student records." }, { status: 403 });
    console.error("[students/patch]", message);
    return NextResponse.json({ error: "Unable to update the student record." }, { status: 500 });
  }
}

export const PATCH = updateStudent;
export const PUT = updateStudent;
