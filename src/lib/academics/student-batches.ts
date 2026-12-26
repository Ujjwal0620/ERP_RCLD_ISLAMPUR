import mongoose from "mongoose";
import Batch from "@/models/Batch";
import Enrollment from "@/models/Enrollment";
import Student from "@/models/Student";

/**
 * Batch membership helpers.
 *
 * Business rule: a student belongs to ONE batch at a time.
 *
 * The authoritative link is the batch ObjectId (`batchId`, mirrored into the
 * legacy `batchIds` array). Names are display-only and must never be used to
 * decide membership: several batches can legitimately share a name (for
 * example two `DOM` batches), so matching on `batch.name` made one student
 * appear in every same-named batch.
 *
 * A legacy document that never received an ObjectId link may still be matched
 * through its exact, non-empty `batchCode` (e.g. `A13`). An empty code is never
 * used as a match — an empty string must not pull every unassigned student in.
 *
 * Nothing in this module deletes a student, fee, payment, attendance or history
 * document. It only reads/writes batch membership links.
 */

export type BatchLike = {
  _id: unknown;
  code?: string | null;
  batchCode?: string | null;
  name?: string | null;
  capacity?: number | null;
  status?: string | null;
};

export type StudentBatchLike = {
  _id: unknown;
  fullName?: unknown;
  studentName?: unknown;
  stCode?: unknown;
  studentNumber?: unknown;
  batch?: unknown;
  batchCode?: unknown;
  batchId?: unknown;
  batchIds?: unknown;
  batchCodes?: unknown;
};

export type BatchMembership = {
  ids: string[];
  codes: string[];
  name: string;
};

function uniqueStrings(values: unknown[]): string[] {
  return [...new Set(values.map((value) => String(value ?? "").trim()).filter(Boolean))];
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item ?? "").trim()).filter(Boolean) : [];
}

/** The single code a batch is identified by. Empty string when it has none. */
export function batchCodeOf(batch: BatchLike): string {
  return String(batch.code || batch.batchCode || "").trim().toUpperCase();
}

export function batchCodesOf(batch: BatchLike): string[] {
  return uniqueStrings([batch.code, batch.batchCode].map((value) => String(value ?? "").trim().toUpperCase()));
}

/**
 * Display names only. Never feed this into a Mongo membership filter: two
 * batches can share the same display name.
 */
export function batchNamesOf(batch: BatchLike): string[] {
  return uniqueStrings([batch.code, batch.batchCode, batch.name]);
}

export function batchIdsOf(batch: BatchLike): mongoose.Types.ObjectId[] {
  return mongoose.isValidObjectId(batch._id) ? [new mongoose.Types.ObjectId(String(batch._id))] : [];
}

/**
 * Mongo filter for the students that belong to this batch.
 *
 * - Exact ObjectId link (authoritative).
 * - Legacy code-only documents (no ObjectId link) with the exact non-empty code.
 *
 * Deliberately does NOT match `batch`/`batchCodes` names, course codes, or
 * series codes.
 */
export function batchMembershipFilter(batch: BatchLike): Record<string, unknown> {
  const id = batch._id;
  const code = batchCodeOf(batch);
  const clauses: Record<string, unknown>[] = [];

  if (mongoose.isValidObjectId(id)) {
    clauses.push({ batchId: id });
    clauses.push({ batchIds: id });
  }

  if (code) {
    // Legacy fallback: only documents that have no ObjectId link at all.
    clauses.push({
      $and: [
        { batchCode: code },
        { $or: [{ batchId: { $exists: false } }, { batchId: null }] },
        { $or: [{ batchIds: { $exists: false } }, { batchIds: { $size: 0 } }, { batchIds: null }] },
      ],
    });
  }

  return clauses.length ? { $or: clauses } : { _id: null };
}

/** Every membership link stored on a student document. */
export function batchMembershipOf(student: StudentBatchLike): BatchMembership {
  const ids = uniqueStrings([...stringList(student.batchIds), String(student.batchId ?? "").trim()]);
  const codes = uniqueStrings([String(student.batchCode ?? "").trim(), ...stringList(student.batchCodes)]).map((code) => code.toUpperCase());
  return { ids, codes, name: String(student.batch ?? "").trim() };
}

/** True when the student is already linked to this exact batch. */
export function isStudentInBatch(student: StudentBatchLike, batch: BatchLike): boolean {
  const targetId = String(batch._id ?? "");
  const membership = batchMembershipOf(student);

  if (membership.ids.length) {
    return Boolean(targetId) && membership.ids.includes(targetId);
  }

  const code = batchCodeOf(batch);
  return Boolean(code) && membership.codes.includes(code);
}

export async function countBatchStudents(batch: BatchLike): Promise<number> {
  const counts = await countBatchStudentsForMany([batch]);
  return counts.get(String(batch._id)) ?? 0;
}

/**
 * Exact per-batch student counts for a list of batches.
 *
 * Each student is attributed once, using their single ObjectId link. Legacy
 * code-only rows are attributed by exact code. No names are involved, so a new
 * batch can never inherit another batch's students.
 */
export async function countBatchStudentsForMany(batches: BatchLike[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!batches.length) return counts;

  const ids = [...new Set(batches.flatMap((batch) => batchIdsOf(batch).map(String)))];
  const codeToBatchIds = new Map<string, string[]>();
  for (const batch of batches) {
    const code = batchCodeOf(batch);
    if (!code) continue;
    const key = String(batch._id);
    const list = codeToBatchIds.get(code) ?? [];
    list.push(key);
    codeToBatchIds.set(code, list);
  }
  const codes = [...codeToBatchIds.keys()];
  if (!ids.length && !codes.length) return counts;

  const objectIds = ids.map((id) => new mongoose.Types.ObjectId(id));

  const [idRows, codeRows] = await Promise.all([
    ids.length
      ? Student.aggregate([
          { $match: { $or: [{ batchId: { $in: objectIds } }, { batchIds: { $in: objectIds } }] } },
          // Multi-batch safe: a student is counted at most once per batch,
          // but can legitimately appear in every batch listed in `batchIds`.
          {
            $project: {
              keys: {
                $setUnion: [
                  { $ifNull: ["$batchIds", []] },
                  { $cond: [{ $ifNull: ["$batchId", false] }, ["$batchId"], []] },
                ],
              },
            },
          },
          { $unwind: "$keys" },
          { $match: { keys: { $in: objectIds } } },
          { $group: { _id: "$keys", count: { $sum: 1 } } },
        ]).catch(() => [])
      : Promise.resolve([]),
    codes.length
      ? Student.aggregate([
          {
            $match: {
              $and: [
                { batchCode: { $in: codes } },
                { $or: [{ batchId: { $exists: false } }, { batchId: null }] },
                { $or: [{ batchIds: { $exists: false } }, { batchIds: { $size: 0 } }, { batchIds: null }] },
              ],
            },
          },
          { $group: { _id: "$batchCode", count: { $sum: 1 } } },
        ]).catch(() => [])
      : Promise.resolve([]),
  ]);

  for (const row of idRows as Array<{ _id: unknown; count: number }>) {
    const key = String(row._id);
    if (ids.includes(key)) counts.set(key, Number(row.count || 0));
  }

  for (const row of codeRows as Array<{ _id: string; count: number }>) {
    const code = String(row._id || "").trim().toUpperCase();
    const targets = codeToBatchIds.get(code) ?? [];
    for (const target of targets) {
      counts.set(target, (counts.get(target) ?? 0) + Number(row.count || 0));
    }
  }

  return counts;
}

function actorObjectId(actorId?: string): mongoose.Types.ObjectId | undefined {
  return actorId && mongoose.isValidObjectId(actorId) ? new mongoose.Types.ObjectId(actorId) : undefined;
}

export type BatchAssignmentConflict = {
  studentId: string;
  name: string;
  stCode: string;
  currentBatchId: string;
  currentBatchCode: string;
  currentBatchName: string;
};

export type AddStudentsResult =
  | {
      ok: true;
      added: number;
      skipped: number;
      skippedIds: string[];
      capacity: number;
      assignedCount: number;
      remaining: number | null;
    }
  | {
      ok: false;
      code: "STUDENTS_NOT_FOUND" | "CAPACITY" | "ALREADY_ASSIGNED";
      message: string;
      details?: Record<string, unknown>;
    };

function studentDisplayName(student: StudentBatchLike): string {
  return String(student.fullName || student.studentName || "").trim();
}

function studentCode(student: StudentBatchLike): string {
  return String(student.stCode || student.studentNumber || "").trim();
}

/**
 * Assigns students to a batch under the multi-batch rule.
 *
 * - A student already in this exact batch is skipped (and membership arrays
 *   normalised if a legacy row still carried inconsistent aliases).
 * - A student in other batches KEEPS all of them; this batch is ADDED to
 *   `batchIds`/`batchCodes` (duplicate enrollment in the same batch is skipped).
 * - `batchId`/`batchCode`/`batch` continue to mirror the primary active batch
 *   (`batchIds[0]`) so synoptic report attribution stays unchanged.
 * - Capacity is enforced for the students actually being added.
 */
export async function addStudentsToBatch(input: {
  studentIds: string[];
  batch: BatchLike;
  actorId?: string;
}): Promise<AddStudentsResult> {
  const requestedIds = [...new Set(input.studentIds.map((id) => String(id ?? "").trim()).filter(Boolean))];
  if (!requestedIds.length) {
    return { ok: true, added: 0, skipped: 0, skippedIds: [], capacity: Number(input.batch.capacity || 0), assignedCount: 0, remaining: null };
  }

  const targetId = String(input.batch._id ?? "");
  const targetCode = batchCodeOf(input.batch);
  const targetName = String(input.batch.name || targetCode || "").trim();
  const targetObjectId = mongoose.isValidObjectId(targetId) ? new mongoose.Types.ObjectId(targetId) : null;

  const students = await Student.find({ _id: { $in: requestedIds } })
    .select("_id fullName studentName stCode studentNumber batch batchCode batchId batchIds batchCodes")
    .lean();

  if (students.length !== requestedIds.length) {
    const found = new Set(students.map((student) => String(student._id)));
    return {
      ok: false,
      code: "STUDENTS_NOT_FOUND",
      message: "Some selected students were not found.",
      details: { missingIds: requestedIds.filter((id) => !found.has(id)) },
    };
  }

  const toAdd: typeof students = [];
  const alreadyInTarget: typeof students = [];
  for (const student of students) {
    if (isStudentInBatch(student as StudentBatchLike, input.batch)) alreadyInTarget.push(student);
    else toAdd.push(student);
  }

  const capacity = Number(input.batch.capacity || 0);
  const currentCount = await countBatchStudents(input.batch);
  if (capacity > 0 && currentCount + toAdd.length > capacity) {
    return {
      ok: false,
      code: "CAPACITY",
      message: `Not enough seats. Remaining: ${Math.max(0, capacity - currentCount)}.`,
      details: { capacity, assignedCount: currentCount, requested: toAdd.length },
    };
  }

  // Resolve legacy code-only links to real batch ids before appending, so no
  // historical membership is lost when adding a new batch.
  const legacyCodes = [...new Set([
    ...students.flatMap((s) => batchMembershipOf(s as StudentBatchLike).codes),
    targetCode,
  ].filter(Boolean))];
  const legacyOwners = legacyCodes.length
    ? await Batch.find({ $or: [{ code: { $in: legacyCodes } }, { batchCode: { $in: legacyCodes } }] })
        .select("_id code batchCode name")
        .lean()
    : [];
  const idByCode = new Map<string, string>();
  for (const owner of legacyOwners as Array<Record<string, unknown>>) {
    for (const code of batchCodesOf(owner as BatchLike)) idByCode.set(code, String(owner._id));
  }
  if (targetObjectId && targetCode) idByCode.set(targetCode, String(targetObjectId));

  const allIds = [
    ...new Set([
      ...students.flatMap((s) => batchMembershipOf(s as StudentBatchLike).ids),
      ...legacyCodes.map((code) => idByCode.get(code)).filter((id): id is string => Boolean(id)),
      ...(targetObjectId ? [String(targetObjectId)] : []),
    ]),
  ];
  const { resolveBatchMap, buildMembershipSet } = await import("@/lib/batches/membership");
  const batchMap = await resolveBatchMap(allIds);
  const actor = actorObjectId(input.actorId);
  const now = new Date();

  const operations = [...toAdd, ...alreadyInTarget].map((student) => {
    const membership = batchMembershipOf(student as StudentBatchLike);
    const ids = [...membership.ids];
    for (const code of membership.codes) {
      const mapped = idByCode.get(code);
      if (mapped && !ids.includes(mapped)) ids.push(mapped);
    }
    if (targetObjectId && !ids.includes(String(targetObjectId))) ids.push(String(targetObjectId));
    // Keep existing primary first; append new batches without disturbing it.
    const primaryId = membership.ids[0] || (targetObjectId ? String(targetObjectId) : "");
    const ordered = primaryId && ids.includes(primaryId)
      ? [primaryId, ...ids.filter((id) => id !== primaryId)]
      : ids;
    const set = buildMembershipSet({
      ids: ordered,
      codes: membership.codes,
      batchMap,
      legacyName: String(student.batch ?? "").trim(),
      actorId: actor,
    });
    set.updatedAt = now;
    return { updateOne: { filter: { _id: student._id }, update: { $set: set } } };
  });

  if (operations.length) {
    await Student.collection.bulkWrite(operations, { ordered: false });
  }

  // Only update active enrollment snapshots for students whose PRIMARY batch is
  // this target (secondary enrollments leave fee/enrollment history untouched).
  const primaryChanged = toAdd
    .filter((student) => {
      const membership = batchMembershipOf(student as StudentBatchLike);
      return !membership.ids.length && !membership.codes.length;
    })
    .map((student) => student._id);
  if (primaryChanged.length && targetObjectId) {
    await Enrollment.updateMany(
      { studentId: { $in: primaryChanged }, status: "ACTIVE" },
      { $set: { batchId: targetObjectId, batchNameSnapshot: targetName } }
    ).catch(() => null);
  }

  return {
    ok: true,
    added: toAdd.length,
    skipped: alreadyInTarget.length,
    skippedIds: alreadyInTarget.map((student) => String(student._id)),
    capacity,
    assignedCount: currentCount + toAdd.length,
    remaining: capacity > 0 ? Math.max(0, capacity - (currentCount + toAdd.length)) : null,
  };
}

export type RemoveStudentsResult = { ok: true; removed: number };

/**
 * Detaches students from exactly one batch.
 *
 * - Removes the batch ObjectId/code from the membership fields.
 * - Blanks the legacy snapshot when it pointed at this batch.
 * - Leaves enrollment snapshots, fees, payments, attendance and history
 *   untouched.
 * - Never deletes students, fees, payments, attendance or history.
 */
export async function removeStudentsFromSpecificBatch(input: {
  batch: BatchLike;
  studentIds?: string[];
  actorId?: string;
}): Promise<RemoveStudentsResult> {
  const targetId = String(input.batch._id ?? "");
  const targetCode = batchCodeOf(input.batch);
  const membership = batchMembershipFilter(input.batch);
  const filter: Record<string, unknown> = Array.isArray(input.studentIds) && input.studentIds.length
    ? { $and: [membership, { _id: { $in: input.studentIds } }] }
    : membership;

  const students = await Student.find(filter)
    .select("_id batch batchCode batchId batchIds batchCodes")
    .lean();

  const actor = actorObjectId(input.actorId);
  const now = new Date();
  const { resolveBatchMap, buildMembershipSet } = await import("@/lib/batches/membership");
  const allRemainingIds = [...new Set(students.flatMap((student) =>
    batchMembershipOf(student as StudentBatchLike).ids.filter((id) => id !== targetId)
  ))];
  const batchMap = await resolveBatchMap(allRemainingIds);

  const operations = students.map((student) => {
    const stored = batchMembershipOf(student as StudentBatchLike);
    const remainingIds = stored.ids.filter((id) => id && id !== targetId);
    const remainingCodes = stored.codes.filter((code) => code && code !== targetCode);
    const legacyPointedHere = !stored.ids.length
      ? stored.codes.includes(targetCode)
      : stored.ids.includes(targetId);
    const set = buildMembershipSet({
      ids: remainingIds,
      codes: remainingCodes,
      batchMap,
      legacyName: legacyPointedHere ? "" : String(student.batch ?? "").trim(),
      actorId: actor,
    });
    set.updatedAt = now;
    return { updateOne: { filter: { _id: student._id }, update: { $set: set } } };
  });

  if (operations.length) {
    await Student.collection.bulkWrite(operations, { ordered: false });
  }

  // Enrollment rows are historical course snapshots. They are intentionally
  // left untouched: detaching a student from a batch must never rewrite the
  // record of which batch they were enrolled in for fee/attendance history.
  return { ok: true, removed: students.length };
}
