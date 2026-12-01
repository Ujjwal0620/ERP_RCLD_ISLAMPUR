import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { cleanStudentName, normalizeStCode } from "@/lib/import/canonical";
import ImportConflict from "@/models/ImportConflict";
import Student from "@/models/Student";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.update");
    const body = await request.json().catch(() => ({})) as { conflictId?: string; newStCode?: string; note?: string };
    const conflictId = String(body.conflictId ?? "");
    const newStCode = normalizeStCode(body.newStCode);
    if (!conflictId) return NextResponse.json({ ok: false, error: "MISSING_CONFLICT" }, { status: 400 });

    const conflict = await ImportConflict.findById(conflictId);
    if (!conflict) return NextResponse.json({ ok: false, error: "CONFLICT_NOT_FOUND" }, { status: 404 });
    const originalCode = normalizeStCode(conflict.stCode);
    const original = await Student.findOne({ $or: [{ stCode: originalCode }, { normalizedStCode: originalCode }, { studentNumber: originalCode }] }).lean();
    if (!original) return NextResponse.json({ ok: false, error: "STUDENT_NOT_FOUND" }, { status: 404 });

    if (newStCode && newStCode !== originalCode) {
      const existing = await Student.findOne({ stCode: newStCode }).select("_id").lean();
      if (existing) return NextResponse.json({ ok: false, error: "ST_CODE_IN_USE" }, { status: 409 });
      const clone: Record<string, unknown> = { ...original } as Record<string, unknown>;
      for (const key of ["_id", "__v", "createdAt", "updatedAt"]) delete clone[key];
      clone.stCode = newStCode;
      clone.currentStCode = newStCode;
      clone.normalizedStCode = newStCode;
      clone.studentNumber = newStCode;
      clone.studentCode = newStCode;
      clone.stCodeNumeric = Number(newStCode.replace(/[^0-9]/g, "")) || 0;
      if (conflict.conflictingName) {
        const name = cleanStudentName(conflict.conflictingName, newStCode);
        clone.fullName = name;
        clone.studentName = name;
        clone.applicantName = name;
        clone.cleanName = name;
        clone.rawName = conflict.conflictingName;
      }
      clone.photoUrl = "";
      clone.hasPhoto = false;
      clone.photoVersion = 0;
      await Student.create(clone);
    }

    conflict.status = "RESOLVED";
    conflict.resolutionNote = String(body.note ?? (newStCode ? `Assigned ${newStCode}` : "Marked resolved")).slice(0, 500);
    conflict.resolvedBy = actor.id as never;
    conflict.resolvedAt = new Date();
    await conflict.save();

    return NextResponse.json({ ok: true, newStCode: newStCode || null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "ASSIGN_CODE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
