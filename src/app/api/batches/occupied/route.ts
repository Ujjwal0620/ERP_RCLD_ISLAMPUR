import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { LIVE_BATCH_FILTER, slotConflictKey, timetableCellKey } from "@/lib/academics/batch-slots";
import { pruneOrphanedSlotLocks } from "@/lib/academics/batch-locks";
import { generateWeeklyGrid, SLOT_COLUMNS } from "@/lib/timetable";
import Batch from "@/models/Batch";

export const runtime = "nodejs";

type OccupiedEntry = { batchCode: string; batchName: string; status: string };

/**
 * GET /api/batches/occupied
 *
 * Returns the timetable cells that are already taken. Only PLANNED/ACTIVE
 * batches reserve a slot: a COMPLETED or CANCELLED batch must never keep a cell
 * locked forever (that was the root cause of the false "slot already occupied"
 * errors).
 *
 * Keys are emitted in the same form the weekly grid UI uses
 * (`day__time__workArea`, lower-cased). Because a slot may have been stored as
 * either "9 AM – 10 AM" or "09:00", equivalent start times are also mapped onto
 * the matching grid cell so the visual grid cannot show a slot as free when the
 * server would reject it.
 */
export async function GET(request: Request) {
  try {
    await requirePermission("courses.manage");
    const url = new URL(request.url);
    const excludeId = (url.searchParams.get("excludeId") || "").trim();
    await connectToDatabase();

    // A deleted batch must never leave a stale reservation behind that makes a
    // freed series look busy. Cheap no-op when the legacy collection is empty.
    await pruneOrphanedSlotLocks().catch(() => 0);

    const batches = await Batch.find({ ...LIVE_BATCH_FILTER })
      .select("code batchCode name status schedule")
      .lean();

    type OccupiedDetailed = OccupiedEntry & { count: number; batches: Array<{ batchCode: string; batchName: string; teacher?: string }> };
    const occupied: Record<string, OccupiedDetailed> = {};
    const byConflictKey = new Map<string, OccupiedDetailed>();
    const schoolByConflictKey = new Map<string, OccupiedDetailed>();

    const addEntry = (map: Map<string, OccupiedDetailed> | Record<string, OccupiedDetailed>, key: string, entry: OccupiedDetailed, isSchool: boolean) => {
      const existing = map instanceof Map ? map.get(key) : (map as Record<string, OccupiedDetailed>)[key];
      if (!existing) {
        const value = { ...entry, count: 1, batches: [entry] };
        if (map instanceof Map) map.set(key, value); else (map as Record<string, OccupiedDetailed>)[key] = value;
        return;
      }
      existing.count += 1;
      if (!existing.batches.some((b) => b.batchCode === entry.batchCode)) existing.batches.push(entry);
      if (!isSchool) existing.batches = [entry]; // exclusive room: last writer wins for display
      existing.batchCode = entry.batchCode;
      existing.batchName = entry.batchName;
      existing.status = entry.status;
    };

    for (const batch of batches) {
      const id = String(batch._id);
      if (excludeId && id === excludeId) continue;
      const entry: OccupiedDetailed = {
        batchCode: String(batch.code || batch.batchCode || ""),
        batchName: String(batch.name || ""),
        status: String(batch.status || ""),
        count: 1,
        batches: [],
      };
      const schedule = Array.isArray(batch.schedule) ? batch.schedule : [];
      for (const slot of schedule as Array<Record<string, unknown>>) {
        const day = String(slot.day || "").trim();
        const time = String(slot.startTime || slot.time || "").trim();
        const workArea = String(slot.workArea || "").trim();
        if (!day || !time || !workArea) continue;
        const series = String(slot.series || "").trim().toUpperCase();
        const isSchool = /^S\d+/i.test(series) || /^S\d+/i.test(entry.batchCode);
        const item = { ...entry, teacher: String(slot.facultyName || batch.facultyName || "") || undefined };
        const gridKey = timetableCellKey(day, time, workArea);
        const conflictKey = slotConflictKey(day, time, workArea);
        if (isSchool) {
          addEntry(occupied, gridKey, item, true);
          addEntry(schoolByConflictKey, conflictKey, item, true);
        } else {
          addEntry(occupied, gridKey, item, false);
          addEntry(byConflictKey, conflictKey, item, false);
        }
      }
    }

    // Map equivalent start-time labels onto the grid's own labels so, e.g., a
    // legacy "09:00" slot also locks the "9 AM – 10 AM" cell.
    for (const row of generateWeeklyGrid()) {
      for (const col of SLOT_COLUMNS) {
        const closeKey = slotConflictKey(row.day, row.time, col);
        const match = byConflictKey.get(closeKey) || schoolByConflictKey.get(closeKey);
        if (!match) continue;
        const gridKey = timetableCellKey(row.day, row.time, col);
        if (!occupied[gridKey]) occupied[gridKey] = { ...match, batches: [...match.batches] };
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
