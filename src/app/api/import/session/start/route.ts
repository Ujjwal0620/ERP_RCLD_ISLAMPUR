import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { ensureCanonicalIndexes } from "@/lib/ensure-indexes";
import ImportLog from "@/models/ImportLog";
import ImportSession from "@/models/ImportSession";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.create");
    await ensureCanonicalIndexes();
    const body = await request.json().catch(() => ({})) as { fileName?: string; mode?: string; studentRows?: number; feeRows?: number; skippedFeeRows?: number; preflight?: Record<string, unknown>; reconcileExisting?: boolean };
    const fileName = String(body.fileName ?? "students.xlsx").slice(0, 240);
    const mode = body.mode === "SYNC" ? "SYNC" : "UPSERT";
    const reconcileExisting = body.reconcileExisting === true;
    const sessionId = randomUUID();

    await ImportSession.create({
      sessionId,
      fileName,
      mode,
      status: "RUNNING",
      actorId: actor.id,
      counts: {
        studentRows: Math.max(0, Number(body.studentRows) || 0),
        feeRows: Math.max(0, Number(body.feeRows) || 0),
        unmatchedFeesSkipped: Math.max(0, Number(body.skippedFeeRows) || 0)
      },
      preflight: { ...(body.preflight ?? {}), reconcileExisting },
      startedAt: new Date()
    });

    await ImportLog.create({
      batchId: sessionId,
      fileName,
      actorId: actor.id,
      status: "RUNNING",
      stats: { mode, studentRows: Number(body.studentRows) || 0, feeRows: Number(body.feeRows) || 0, inserted: 0, updated: 0, duplicatesSkipped: 0, matchedFees: 0, orphanFees: 0 },
      startedAt: new Date()
    });

    return NextResponse.json({ ok: true, sessionId, mode });
  } catch (error) {
    const message = error instanceof Error ? error.message : "IMPORT_SESSION_START_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
