import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import ImportConflict from "@/models/ImportConflict";
import ImportSession from "@/models/ImportSession";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("students.create");
    const sessionId = new URL(request.url).searchParams.get("sessionId") ?? "";
    if (!sessionId) return NextResponse.json({ ok: false, error: "MISSING_SESSION" }, { status: 400 });
    const session = await ImportSession.findOne({ sessionId, actorId: actor.id }).lean();
    if (!session) return NextResponse.json({ ok: false, error: "SESSION_NOT_FOUND" }, { status: 404 });
    const conflicts = await ImportConflict.find({ sessionId, status: "OPEN" }).sort({ createdAt: -1 }).limit(50).lean();
    return NextResponse.json({ ok: true, session, conflicts });
  } catch (error) {
    const message = error instanceof Error ? error.message : "STATUS_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
