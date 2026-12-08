import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Batch from "@/models/Batch";

export const runtime = "nodejs";

function norm(s: unknown) { return String(s || "").trim().toLowerCase(); }
function slotKey(day: unknown, time: unknown, workArea: unknown) {
  return `${norm(day)}__${norm(time)}__${norm(workArea)}`;
}

export async function GET(request: Request) {
  try {
    await requirePermission("courses.manage");
    const url = new URL(request.url);
    const excludeId = (url.searchParams.get("excludeId") || "").trim();
    await connectToDatabase();

    const filter: Record<string, unknown> = { active: { $ne: false }, status: { $ne: "CANCELLED" } };
    const batches = await Batch.find(filter).select("code name status schedule active").lean();
    const occupied: Record<string, { batchCode: string; batchName: string; status: string }> = {};

    for (const b of batches) {
      const id = String(b._id);
      if (excludeId && id === excludeId) continue;
      const schedule = Array.isArray(b.schedule) ? b.schedule : [];
      for (const s of schedule as Array<Record<string, unknown>>) {
        const day = String(s.day || "");
        const time = String(s.startTime || s.time || ""); // support legacy-ish field
        const workArea = String(s.workArea || "");
        if (!day || !time || !workArea) continue;
        const key = slotKey(day, time, workArea);
        if (!occupied[key]) {
          occupied[key] = { batchCode: String(b.code || ""), batchName: String(b.name || ""), status: String(b.status || "") };
        }
      }
    }

    return NextResponse.json({ occupied });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    console.error("[batches/occupied]", message);
    return NextResponse.json({ error: "Unable to load occupied slots." }, { status: 500 });
  }
}
