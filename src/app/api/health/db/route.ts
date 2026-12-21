import { NextResponse } from "next/server";
import { getDbHealth } from "@/lib/db";
import { requirePermission } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export async function GET() {
  try {
    await requirePermission("students.read");
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ ok: false, error: "UNAUTHENTICATED" }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
    return NextResponse.json({ ok: false, error: "AUTH_ERROR" }, { status: 401 });
  }

  const health = await getDbHealth();
  // Never expose secrets/URI. Only operational metrics.
  return NextResponse.json(health, {
    status: health.ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
