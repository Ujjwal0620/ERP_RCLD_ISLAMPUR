import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Student from "@/models/Student";
import { firstStCode } from "@/lib/import/canonical";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 100);
    if (!q) return NextResponse.json({ ok: true, results: [] });
    await connectToDatabase();
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const results = await Student.find({
      status: { $ne: "ARCHIVED" },
      archived: { $ne: true },
      $or: [{ stCode: regex }, { normalizedStCode: regex }, { studentNumber: regex }, { cleanName: regex }, { fullName: regex }, { studentName: regex }, { fatherName: regex }, { primaryPhone: regex }, { phones: regex }, { formNo: regex }]
    }).select("stCode normalizedStCode studentNumber regnNo cleanName fullName course primaryPhone photoUrl").sort({ admissionDate: -1 }).limit(8).lean();
    return NextResponse.json({ ok: true, results: results.map((student) => ({
      stCode: firstStCode(student.stCode, student.normalizedStCode, student.studentNumber, student.regnNo),
      name: String(student.cleanName || student.fullName || "Name not recorded"),
      course: String(student.course ?? ""),
      phone: String(student.primaryPhone ?? "")
    })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SEARCH_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
