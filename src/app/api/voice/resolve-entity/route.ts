import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Student from "@/models/Student";
import Batch from "@/models/Batch";
import { normalizeStCode } from "@/lib/import/canonical";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

const schema = z.object({
  entityType: z.enum(["student_profile", "student_fee_ledger", "batch", "batch_sheet"]),
  query: z.string().trim().min(1).max(120),
});

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const body = await request.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });

    await connectToDatabase();
    const { entityType, query } = parsed.data;
    const code = normalizeStCode(query);
    const raw = query.trim();

    if (entityType === "student_profile" || entityType === "student_fee_ledger") {
      const or: Record<string, unknown>[] = [];
      if (code) {
        or.push({ stCode: code }, { normalizedStCode: code }, { studentNumber: code }, { regnNo: code }, { registrationNoHo: code }, { formNo: code });
        if (/^\d+$/.test(code)) or.push({ stCodeNumeric: Number(code) });
      }
      const rx = new RegExp(escapeRegex(raw), "i");
      or.push({ fullName: rx }, { applicantName: rx }, { studentName: rx });
      if (/^\d{7,15}$/.test(raw.replace(/\D/g, ""))) {
        const digits = raw.replace(/\D/g, "");
        or.push({ mobileNumber: digits }, { studentMobile: digits }, { phone: digits });
      }

      const student = await Student.findOne({ $or: or })
        .select("_id stCode normalizedStCode studentNumber fullName applicantName studentName currentCourse courseName")
        .lean();
      if (!student) return NextResponse.json({ ok: false, error: "Student not found." }, { status: 404 });

      const id = String(student._id);
      const path = entityType === "student_fee_ledger"
        ? `/dashboard/students/${encodeURIComponent(id)}?tab=fees`
        : `/dashboard/students/${encodeURIComponent(id)}`;
      const name = String(student.fullName || student.applicantName || student.studentName || "").trim();
      const stCode = String(student.stCode || student.normalizedStCode || student.studentNumber || "").trim();
      return NextResponse.json({ ok: true, path, label: name || stCode || "student", stCode, name });
    }

    if (entityType === "batch" || entityType === "batch_sheet") {
      const rx = new RegExp(`^${escapeRegex(raw)}$`, "i");
      const contains = new RegExp(escapeRegex(raw), "i");
      const batch = await Batch.findOne({ $or: [{ code: rx }, { batchCode: rx }, { name: rx }, { code: contains }, { name: contains }] })
        .select("_id code batchCode name")
        .lean();
      if (!batch) return NextResponse.json({ ok: false, error: "Batch not found." }, { status: 404 });
      const id = String(batch._id);
      const path = entityType === "batch_sheet" ? `/dashboard/batches/${encodeURIComponent(id)}/sheet` : `/dashboard/batches/${encodeURIComponent(id)}`;
      const label = String(batch.code || batch.batchCode || batch.name || "batch").trim();
      return NextResponse.json({ ok: true, path, label, id });
    }

    return NextResponse.json({ ok: false, error: "Unsupported entity." }, { status: 400 });
  } catch (error) {
    console.error("[Voice/ResolveEntity]", error);
    return NextResponse.json({ ok: false, error: "Could not resolve entity." }, { status: 500 });
  }
}
