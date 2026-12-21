import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { copyPreviousMonthOfficeTargets, loadSynopticOfficeTargets, saveSynopticOfficeTargets } from "@/lib/reports/synoptic-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

const headSchema = z.object({
  key: z.string().trim().min(1),
  label: z.string().trim().optional().default(""),
  targetedStudents: z.coerce.number().min(0).default(0),
  targetedAmount: z.coerce.number().min(0).default(0),
  nonTargetedStudents: z.coerce.number().min(0).default(0),
  nonTargetedAmount: z.coerce.number().min(0).default(0),
});

const putSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  heads: z.array(headSchema).min(1).max(20),
  copyPrevious: z.boolean().optional().default(false),
});

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    const url = new URL(request.url);
    const month = url.searchParams.get("month") || "";
    const targets = await loadSynopticOfficeTargets(month || new Date().toISOString().slice(0, 7));
    return NextResponse.json({ ok: true, targets }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SYNOPTIC_TARGETS_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function PUT(request: Request) {
  try {
    const actor = await requirePermission("students.manage");
    const body = await request.json().catch(() => ({}));
    const parsed = putSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ ok: false, error: "Invalid office target payload.", issues: parsed.error.flatten() }, { status: 400 });
    const targets = parsed.data.copyPrevious
      ? await copyPreviousMonthOfficeTargets(parsed.data.month, String(actor.id || actor.email || "admin"))
      : await saveSynopticOfficeTargets(parsed.data.month, parsed.data.heads as never[], String(actor.id || actor.email || "admin"));
    return NextResponse.json({ ok: true, targets });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SYNOPTIC_TARGETS_SAVE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    if (status === 500) console.error("[reports/synoptic/targets]", { message });
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
