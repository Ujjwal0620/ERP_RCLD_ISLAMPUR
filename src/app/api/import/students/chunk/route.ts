import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { ensureCanonicalIndexes } from "@/lib/ensure-indexes";
import { extractNormalizedStCode } from "@/lib/import/canonical";
import { dedupeStudentRows, normalizeStudentRow, type RawStudentRow } from "@/lib/import/canonical-rows";
import { guardStudentImportUpdate } from "@/lib/import/import-field-guard";
import ImportConflict from "@/models/ImportConflict";
import ImportSession from "@/models/ImportSession";
import Student from "@/models/Student";
import { invalidateCourseOptions } from "@/lib/course-options";

export const runtime = "nodejs";
export const maxDuration = 300;

type ConflictPayload = { stCode?: string; rowNumber?: number; primaryName?: string; conflictingName?: string };

const VOLATILE_FIELDS = new Set(["lastImportedAt", "updatedAt", "createdAt"]);

function comparable(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return JSON.stringify(value.map((item) => comparable(item)));
  if (value && typeof value === "object") {
    return JSON.stringify(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, comparable(item)]));
  }
  return JSON.stringify(value ?? null);
}

function hasChanges(existing: Record<string, unknown>, next: Record<string, unknown>): boolean {
  return Object.keys(next).some((key) => {
    if (VOLATILE_FIELDS.has(key)) return false;
    return comparable(existing[key]) !== comparable(next[key]);
  });
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.create");
    await ensureCanonicalIndexes();
    const body = await request.json().catch(() => ({})) as { sessionId?: string; rows?: RawStudentRow[]; conflicts?: ConflictPayload[] };
    const sessionId = String(body.sessionId ?? "");
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 2000) : [];
    if (!sessionId || rows.length === 0) return NextResponse.json({ ok: false, error: "INVALID_CHUNK" }, { status: 400 });

    const session = await ImportSession.findOne({ sessionId, actorId: actor.id });
    if (!session) return NextResponse.json({ ok: false, error: "SESSION_NOT_FOUND" }, { status: 404 });
    if (session.status !== "RUNNING") return NextResponse.json({ ok: false, error: `SESSION_${session.status}` }, { status: 409 });

    const deduped = dedupeStudentRows(rows);
    const seenInSession = new Set(session.stCodes ?? []);
    const conflicts: ConflictPayload[] = [...(body.conflicts ?? []), ...deduped.conflicts];
    const normalizedRows: NonNullable<ReturnType<typeof normalizeStudentRow>>[] = [];
    const acceptedCodes: string[] = [];

    for (const row of deduped.rows) {
      const normalized = normalizeStudentRow(row);
      if (!normalized) {
        conflicts.push({ stCode: "", rowNumber: Number(row.__row ?? 0), primaryName: String(row.St_Name ?? ""), conflictingName: "MISSING_ST_CODE" });
        continue;
      }
      if (seenInSession.has(normalized.stCode)) {
        conflicts.push({ stCode: normalized.stCode, rowNumber: Number(row.__row ?? 0), primaryName: normalized.set.cleanName as string, conflictingName: "CROSS_CHUNK_DUPLICATE" });
        continue;
      }
      seenInSession.add(normalized.stCode);
      acceptedCodes.push(normalized.stCode);
      normalizedRows.push(normalized);
    }

    const existingByCode = new Map<string, Record<string, unknown>>();
    if (acceptedCodes.length) {
      const existingStudents = await Student.find({
        $or: [
          { stCode: { $in: acceptedCodes } },
          { normalizedStCode: { $in: acceptedCodes } },
          { studentNumber: { $in: acceptedCodes } }
        ]
      }).lean();
      for (const doc of existingStudents) {
        const code = extractNormalizedStCode(doc.stCode || doc.normalizedStCode || doc.studentNumber, doc.fullName || doc.studentName);
        if (code) existingByCode.set(code, doc as Record<string, unknown>);
      }
    }
    const changedRows = normalizedRows
      .map((normalized) => {
        const existing = existingByCode.get(normalized.stCode);
        return { normalized, existing, set: guardStudentImportUpdate(normalized.set, existing) };
      })
      .filter(({ existing, set }) => !existing || hasChanges(existing, set));
    const operations = changedRows.map(({ normalized, set }) => ({
      updateOne: {
        filter: {
          $or: [
            { stCode: normalized.stCode },
            { normalizedStCode: normalized.stCode },
            { studentNumber: normalized.stCode }
          ]
        },
        update: { $set: set, $setOnInsert: { photoUrl: "", hasPhoto: false, photoVersion: 0 } },
        upsert: true
      }
    }));

    let inserted = 0;
    let updated = 0;
    if (operations.length) {
      const result = await Student.bulkWrite(operations as never, { ordered: false });
      inserted = (result.upsertedCount ?? 0) || 0;
      updated = (result.modifiedCount ?? 0) || 0;
    }
    const skipped = Math.max(0, acceptedCodes.length - inserted - updated);

    if (acceptedCodes.length) await ImportSession.updateOne({ sessionId }, { $addToSet: { stCodes: { $each: acceptedCodes } } });

    const conflictOps = conflicts
      .filter((conflict) => String(conflict.stCode ?? "") !== "")
      .map((conflict) => ({
        updateOne: {
          filter: { sessionId, kind: "DUPLICATE_ST_CODE", stCode: String(conflict.stCode), rowNumber: Number(conflict.rowNumber ?? 0) },
          update: {
            $set: {
              sessionId,
              fileName: session.fileName,
              kind: "DUPLICATE_ST_CODE",
              stCode: String(conflict.stCode),
              rowNumber: Number(conflict.rowNumber ?? 0),
              primaryName: String(conflict.primaryName ?? ""),
              conflictingName: String(conflict.conflictingName ?? ""),
              details: { source: "student_chunk" }
            },
            $setOnInsert: { status: "OPEN" }
          },
          upsert: true
        }
      }));
    if (conflictOps.length) await ImportConflict.bulkWrite(conflictOps as never, { ordered: false });

    await ImportSession.updateOne({ sessionId }, {
      $inc: {
        "counts.inserted": inserted,
        "counts.updated": updated,
        "counts.duplicatesMerged": deduped.conflicts.length,
        "counts.conflicts": conflicts.length,
        "counts.warnings": deduped.rows.reduce((sum, row) => sum + (normalizeStudentRow(row)?.warnings.length ?? 0), 0)
      }
    });

    invalidateCourseOptions();
    return NextResponse.json({ ok: true, received: rows.length, inserted, updated, skipped, duplicatesMerged: deduped.conflicts.length, conflicts: conflicts.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "STUDENT_CHUNK_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
