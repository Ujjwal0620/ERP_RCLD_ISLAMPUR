import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/rbac";
import AuditLog from "@/models/AuditLog";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await requireSuperAdmin();
    await connectToDatabase();
    const url = new URL(request.url);
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 50)));
    const logs = await AuditLog.find({ action: { $regex: "^access_control\\." } })
      .sort({ createdAt: -1 }).limit(limit).lean();
    return NextResponse.json({ items: (logs as Array<Record<string, unknown>>).map((l) => ({
      id: String(l._id),
      action: l.action,
      summary: String(l.summary || ""),
      actorName: String(l.actorName || ""),
      actorRole: String(l.actorRole || ""),
      entityType: l.entityType,
      entityId: l.entityId,
      previousValues: (l.previousValues as unknown) ?? null,
      newValues: (l.newValues as unknown) ?? null,
      createdAt: l.createdAt,
    })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
    return NextResponse.json({ error: "Unable to load audit logs." }, { status: 500 });
  }
}
