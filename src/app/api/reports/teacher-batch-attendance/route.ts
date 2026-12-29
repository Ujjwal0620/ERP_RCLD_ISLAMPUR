import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { loadTeacherBatchAttendanceRegister } from "@/lib/reports/teacher-batch-attendance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

const querySchema = z.object({
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  teacherId: z.string().trim().min(1).optional().default("all"),
  category: z.enum(["ALL", "DIPLOMA", "CODING", "SCHOOL"]).optional().default("ALL"),
});

export async function GET(request: Request) {
  try {
    const user = await requirePermission("reports.daily");
    const url = new URL(request.url);
    const parsed = querySchema.safeParse({
      date: url.searchParams.get("date") || undefined,
      teacherId: url.searchParams.get("teacherId") || undefined,
      category: url.searchParams.get("category") || undefined,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid filter. Use date=YYYY-MM-DD, teacherId=all|<id>, category=ALL|DIPLOMA|CODING|SCHOOL." },
        { status: 400 }
      );
    }

    const report = await loadTeacherBatchAttendanceRegister({
      date: parsed.data.date,
      teacherId: parsed.data.teacherId,
      category: parsed.data.category,
      user,
    });
    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ ok: false, error: "Permission denied." }, { status: 403 });
    if (message.includes("Invalid IST date")) return NextResponse.json({ ok: false, error: message }, { status: 400 });
    console.error("[reports/teacher-batch-attendance]", { stage: "load", message });
    return NextResponse.json({ ok: false, error: "Unable to load teacher attendance register." }, { status: 500 });
  }
}
