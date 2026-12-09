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
          // One student = one batch: prefer the single `batchId` alias, then the
          // first array entry. This also stops a legacy multi-array row from
          // being counted in several batches.
          { $project: { key: { $ifNull: ["$batchId", { $arrayElemAt: ["$batchIds", 0] }] } } },
          { $match: { key: { $in: objectIds } } },
          { $group: { _id: "$key", count: { $sum: 1 } } },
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
 * Assigns students to one batch under the single-batch rule.
 *
 * - A student already in this exact batch is skipped (and normalised if a
 *   legacy row still carries extra links).
 * - A student assigned to another batch is NOT moved silently: the whole
 *   request fails with `ALREADY_ASSIGNED` so the UI can point at Shift Batch.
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
  const otherIdCandidates: Array<{ student: (typeof students)[number]; ids: string[] }> = [];
  const legacyCandidates: Array<{ student: (typeof students)[number]; codes: string[] }> = [];
  const conflicts: BatchAssignmentConflict[] = [];

  for (const student of students) {
    if (isStudentInBatch(student as StudentBatchLike, input.batch)) {
      alreadyInTarget.push(student);
      continue;
    }

    const membership = batchMembershipOf(student as StudentBatchLike);

    if (membership.ids.length) {
      const otherIds = membership.ids.filter((id) => id !== targetId);
      if (otherIds.length) {
        otherIdCandidates.push({ student, ids: otherIds });
      } else {
        toAdd.push(student);
      }
      continue;
    }

    // No ObjectId link: resolve the legacy code against real batches so a stale
    // snapshot cannot permanently block an otherwise unassigned student.
    const codes = membership.codes.filter((code) => code !== targetCode);
    if (!codes.length) {
      toAdd.push(student);
      continue;
    }
    legacyCandidates.push({ student, codes });
  }

  const candidateIdValues = [...new Set(otherIdCandidates.flatMap((item) => item.ids))]
    .filter((id) => mongoose.isValidObjectId(id));
  const candidateCodes = [...new Set(legacyCandidates.flatMap((item) => item.codes))];

  const [idOwners, codeOwners] = await Promise.all([
    candidateIdValues.length
      ? Batch.find({ _id: { $in: candidateIdValues } }).select("_id code batchCode name").lean()
      : Promise.resolve([]),
    candidateCodes.length
      ? Batch.find({
          active: { $ne: false },
          $or: [{ code: { $in: candidateCodes } }, { batchCode: { $in: candidateCodes } }],
        })
          .select("_id code batchCode name")
          .lean()
      : Promise.resolve([]),
  ]);

  const ownerById = new Map<string, (typeof idOwners)[number]>();
  for (const owner of idOwners) ownerById.set(String(owner._id), owner);
  const ownerByCode = new Map<string, (typeof codeOwners)[number]>();
  for (const owner of codeOwners) ownerByCode.set(batchCodeOf(owner as BatchLike), owner);

  for (const { student, ids } of otherIdCandidates) {
    // A pointer to a deleted batch is stale, not a second live batch.
    const owner = ids.map((id) => ownerById.get(id)).find(Boolean);
    if (owner && String(owner._id) !== targetId) {
      conflicts.push({
        studentId: String(student._id),
        name: studentDisplayName(student as StudentBatchLike),
        stCode: studentCode(student as StudentBatchLike),
        currentBatchId: String(owner._id),
        currentBatchCode: String(owner.code || owner.batchCode || ""),
        currentBatchName: String(owner.name || ""),
      });
    } else {
      toAdd.push(student);
    }
  }

  for (const { student, codes } of legacyCandidates) {
    const owner = codes.map((code) => ownerByCode.get(code)).find(Boolean);
    if (owner && String(owner._id) !== targetId) {
      conflicts.push({
        studentId: String(student._id),
        name: studentDisplayName(student as StudentBatchLike),
        stCode: studentCode(student as StudentBatchLike),
        currentBatchId: String(owner._id),
        currentBatchCode: String(owner.code || owner.batchCode || ""),
        currentBatchName: String(owner.name || ""),
      });
    } else {
      // Stale code with no live batch (or already the target): safe to assign.
      toAdd.push(student);
    }
  }

  if (conflicts.length) {
    const codes = [...new Set(conflicts.map((conflict) => conflict.currentBatchCode).filter(Boolean))].slice(0, 4);
    const hint = codes.length ? ` (${codes.join(", ")})` : "";
    return {
      ok: false,
      code: "ALREADY_ASSIGNED",
      message: `Student(s) already assigned to another batch${hint}. Remove them from their current batch or use Shift Batch to move them.`,
      details: { conflicts },
    };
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

  const actor = actorObjectId(input.actorId);
  const now = new Date();
  const membershipValues = {
    batch: targetName,
    batchCode: targetCode,
    ...(targetObjectId ? { batchId: targetObjectId, batchIds: [targetObjectId] } : { batchIds: [] }),
    batchCodes: targetCode ? [targetCode] : [],
    ...(actor ? { updatedBy: actor } : {}),
    updatedAt: now,
  };

  // Add the new students AND normalise anyone who was already in this batch but
  // still carried legacy extra links. This is a membership-only update.
  const normaliseIds = alreadyInTarget
    .filter((student) => {
      const membership = batchMembershipOf(student as StudentBatchLike);
      return membership.ids.length > 1
        || membership.ids.some((id) => id !== targetId)
        || membership.codes.some((code) => code !== targetCode);
    })
    .map((student) => String(student._id));

  const operations = [...toAdd, ...alreadyInTarget.filter((student) => normaliseIds.includes(String(student._id)))].map((student) => ({
    updateOne: {
      filter: { _id: student._id },
      update: { $set: membershipValues },
    },
  }));

  if (operations.length) {
    await Student.collection.bulkWrite(operations, { ordered: false });
  }

  // Keep active enrollment snapshots in sync without touching fee or history data.
  const touchedIds = toAdd.map((student) => student._id);
  if (touchedIds.length) {
    await Enrollment.updateMany(
      { studentId: { $in: touchedIds }, status: "ACTIVE" },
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

  const operations = students.map((student) => {
    const stored = batchMembershipOf(student as StudentBatchLike);
    const remainingIds = stored.ids.filter((id) => id && id !== targetId);
    const remainingCodes = stored.codes.filter((code) => code && code !== targetCode);
    const legacyPointedHere = !stored.ids.length
      ? stored.codes.includes(targetCode)
      : stored.ids.includes(targetId);
    const remainingName = legacyPointedHere ? "" : String(student.batch ?? "").trim();

    return {
      updateOne: {
        filter: { _id: student._id },
        update: {
          $set: {
            batch: remainingName,
            batchCode: remainingCodes[0] ?? "",
            batchId: remainingIds[0] && mongoose.isValidObjectId(remainingIds[0])
              ? new mongoose.Types.ObjectId(remainingIds[0])
              : null,
            batchIds: remainingIds
              .filter((id) => mongoose.isValidObjectId(id))
              .map((id) => new mongoose.Types.ObjectId(id)),
            batchCodes: remainingCodes,
            ...(actor ? { updatedBy: actor } : {}),
            updatedAt: now,
          },
        },
      },
    };
  });

  if (operations.length) {
    await Student.collection.bulkWrite(operations, { ordered: false });
  }

  // Enrollment rows are historical course snapshots. They are intentionally
  // left untouched: detaching a student from a batch must never rewrite the
  // record of which batch they were enrolled in for fee/attendance history.
  return { ok: true, removed: students.length };
}
