import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { buildStudentQuality, normalizeGender, normalizeStCode, parsePhones, parseSafeDate } from "@/lib/import/canonical";
import Student from "@/models/Student";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ stCode: string }> }) {
  try {
    const actor = await requirePermission("students.update");
    const stCode = normalizeStCode((await context.params).stCode);
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const student = await Student.findOne({ stCode });
    if (!student) return NextResponse.json({ ok: false, error: "STUDENT_NOT_FOUND" }, { status: 404 });

    const set: Record<string, unknown> = {};
    for (const key of ["fatherName", "address", "qualification", "formNo", "course", "cleanName", "primaryPhone"]) {
      if (body[key] !== undefined) set[key] = String(body[key] ?? "").trim();
    }
    if (body.dob !== undefined) {
      const parsed = parseSafeDate(body.dob);
      set.dob = parsed.date;
      set.dateOfBirth = parsed.date;
      if (parsed.invalid) set.rawDob = parsed.raw;
    }
    if (body.gender !== undefined) {
      const gender = normalizeGender(body.gender);
      set.gender = gender ?? "";
      set.sex = gender ?? "";
    }
    if (body.phones !== undefined) {
      const phones = parsePhones(Array.isArray(body.phones) ? body.phones.join(",") : body.phones);
      set.phones = phones.phones;
      set.phoneNumbers = phones.phones;
      set.primaryPhone = phones.primaryPhone;
    }
    if (Object.keys(set).length === 0) return NextResponse.json({ ok: false, error: "NO_FIELDS" }, { status: 400 });

    const merged = { ...student.toObject(), ...set };
    const quality = buildStudentQuality({
      dob: merged.dob ?? null,
      fatherName: merged.fatherName ?? null,
      address: merged.address ?? null,
      primaryPhone: merged.primaryPhone || merged.studentMobile || null,
      qualification: merged.qualification ?? null,
      formNo: merged.formNo ?? null,
      gender: merged.gender || null,
      photoUrl: merged.photoUrl || null,
      hasPhoto: Boolean(merged.hasPhoto),
      feePaymentsCount: Number(merged.feePaymentsCount ?? 0),
      dataIssues: Array.isArray(merged.dataIssues) ? merged.dataIssues.filter((issue: string) => issue !== "NO_FEES_MAPPED" && issue !== "INVALID_DOB" && issue !== "INVALID_GENDER") : []
    });
    if (body.dob !== undefined && !parseSafeDate(body.dob).date && String(body.dob ?? "").trim()) quality.dataIssues.push("INVALID_DOB");
    if (body.gender !== undefined && !normalizeGender(body.gender) && String(body.gender ?? "").trim()) quality.dataIssues.push("INVALID_GENDER");

    set.missingFields = quality.missingFields;
    set.dataIssues = [...new Set(quality.dataIssues)];
    set.isProfileComplete = quality.isProfileComplete;
    set.dataStatus = quality.isProfileComplete ? "COMPLETE" : "INCOMPLETE";
    set.updatedBy = actor.id;

    const updated = await Student.findOneAndUpdate({ stCode }, { $set: set }, { new: true, runValidators: true }).lean();
    return NextResponse.json({ ok: true, student: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "QUICK_FIX_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
