import { connectToDatabase } from "@/lib/db";
import ImportConflict from "@/models/ImportConflict";
import Student from "@/models/Student";

type MongoCollection = typeof Student.collection;
type IndexLike = { name?: string; key?: unknown; unique?: boolean; partialFilterExpression?: unknown };

const ALIAS_INDEX_NAMES: Record<string, string> = {
  studentNumber: "student_number_lookup",
  normalizedStCode: "student_normalized_code_lookup",
  studentCode: "student_code_lookup",
  stCode: "student_stcode_unique"
};

let definitionsEnsured = false;
let definitionsPending: Promise<void> | null = null;
let canonicalEnsured = false;
let canonicalPending: Promise<void> | null = null;

function indexKey(index: IndexLike): Record<string, unknown> {
  return (index.key ?? {}) as Record<string, unknown>;
}

function isIndexNotFound(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /index .* does not exist/i.test(message) || /ns not found/i.test(message) || /cannot find index/i.test(message);
}

async function dropIndex(collection: MongoCollection, name: string): Promise<void> {
  try {
    await collection.dropIndex(name);
  } catch (error) {
    if (!isIndexNotFound(error)) throw error;
  }
}

/**
 * One-time repair of the canonical code aliases. This is intentionally only
 * called from the import pipeline / maintenance paths, never from a page load.
 */
async function repairStudentCodeIndexes(): Promise<void> {
  const indexes = await Student.collection.indexes() as IndexLike[];
  for (const index of indexes) {
    const key = indexKey(index);
    const fields = Object.keys(key);
    if (fields.length !== 1) continue;
    const field = fields[0];
    const wantedName = ALIAS_INDEX_NAMES[field];
    if (!wantedName || !index.name) continue;
    const isWanted = index.name === wantedName
      && Boolean(index.partialFilterExpression)
      && (field === "stCode" ? index.unique === true : !index.unique);
    if (isWanted) continue;
    await dropIndex(Student.collection, index.name);
  }

  await Student.collection.updateMany(
    {
      $and: [
        { stCode: { $type: "string", $gt: "" } },
        { $or: [
          { studentNumber: { $in: ["", null] } },
          { studentNumber: { $exists: false } },
          { normalizedStCode: { $in: ["", null] } },
          { normalizedStCode: { $exists: false } },
          { studentCode: { $in: ["", null] } },
          { studentCode: { $exists: false } }
        ] }
      ]
    },
    [{
      $set: {
        studentNumber: { $cond: [{ $eq: [{ $ifNull: ["$studentNumber", ""] }, ""] }, "$stCode", "$studentNumber"] },
        normalizedStCode: { $cond: [{ $eq: [{ $ifNull: ["$normalizedStCode", ""] }, ""] }, "$stCode", "$normalizedStCode"] },
        studentCode: { $cond: [{ $eq: [{ $ifNull: ["$studentCode", ""] }, ""] }, "$stCode", "$studentCode"] }
      }
    }] as never
  );
}

/**
 * Create the indexes the app relies on. Safe to run repeatedly; createIndex is
 * a no-op when an equivalent index already exists. Never drops or rewrites.
 */
async function createCanonicalIndexes(): Promise<void> {
  await Promise.allSettled([
    // Code aliases are not declared on the schema (they are kept in sync by the
    // import pipeline), so they must be created explicitly.
    Student.collection.createIndex({ studentNumber: 1 }, { name: "student_number_lookup", partialFilterExpression: { studentNumber: { $gt: "" } } }),
    Student.collection.createIndex({ normalizedStCode: 1 }, { name: "student_normalized_code_lookup", partialFilterExpression: { normalizedStCode: { $gt: "" } } }),
    Student.collection.createIndex({ studentCode: 1 }, { name: "student_code_lookup", partialFilterExpression: { studentCode: { $gt: "" } } }),
    // Directory / dashboard read paths. These are additive and only speed up
    // filters, counts and course lists; they do not change any document.
    Student.collection.createIndex({ status: 1, archived: 1, isProfileComplete: 1 }, { name: "student_visible_profile_health" }),
    Student.collection.createIndex({ status: 1, archived: 1, hasFeesMapped: 1 }, { name: "student_visible_fee_health" }),
    Student.collection.createIndex({ status: 1, archived: 1, feePaymentsCount: 1 }, { name: "student_visible_fee_count" }),
    Student.collection.createIndex({ status: 1, archived: 1, courseName: 1 }, { name: "student_visible_course_name" }),
    // Supports the directory's course dropdown (`distinct("courseName")`) and
    // course filtering without a collection scan.
    Student.collection.createIndex({ courseName: 1 }, { name: "student_course_name" }),
    // Single-batch lookups (`batchId`) are used by every roster/count path.
    Student.collection.createIndex({ batchId: 1 }, { name: "student_batch_id" }),
    // Declared on ImportConflict but created here as well so an existing
    // deployment picks it up on startup without a manual migration.
    ImportConflict.collection.createIndex({ status: 1, createdAt: -1 }, { name: "import_conflict_open_recent" })
  ]);
}

/**
 * Startup-safe variant: creates indexes but never repairs or drops anything.
 * Called from `src/instrumentation.ts` so request paths stay read-only.
 */
export async function ensureCanonicalIndexDefinitions(): Promise<void> {
  if (definitionsEnsured) return;
  if (!definitionsPending) {
    definitionsPending = connectToDatabase()
      .then(createCanonicalIndexes)
      .then(() => { definitionsEnsured = true; })
      .catch(() => { definitionsPending = null; });
  }
  await definitionsPending;
}

/**
 * Full canonical setup used by the import pipeline, which depends on the
 * unique code indexes and the filled code aliases. Do not call this from a
 * normal page render.
 */
export async function ensureCanonicalIndexes(): Promise<void> {
  if (canonicalEnsured) return;
  if (!canonicalPending) {
    canonicalPending = connectToDatabase()
      .then(async () => {
        await repairStudentCodeIndexes();
        await createCanonicalIndexes();
      })
      .then(() => {
        canonicalEnsured = true;
        definitionsEnsured = true;
      })
      .catch(() => { canonicalPending = null; });
  }
  await canonicalPending;
}
