import { connectToDatabase } from "@/lib/db";
import FeePayment from "@/models/FeePayment";
import ImportConflict from "@/models/ImportConflict";
import ImportSession from "@/models/ImportSession";
import Student from "@/models/Student";

type MongoCollection = typeof Student.collection;
type IndexLike = { name?: string; key?: unknown; unique?: boolean; partialFilterExpression?: unknown };

const ALIAS_INDEX_NAMES: Record<string, string> = {
  studentNumber: "student_number_lookup",
  normalizedStCode: "student_normalized_code_lookup",
  studentCode: "student_code_lookup",
  stCode: "student_stcode_unique"
};

let ensured = false;
let pending: Promise<void> | null = null;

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

async function ensure(): Promise<void> {
  await connectToDatabase();
  await repairStudentCodeIndexes();
  await Promise.allSettled([
    Student.collection.createIndex({ studentNumber: 1 }, { name: "student_number_lookup", partialFilterExpression: { studentNumber: { $gt: "" } } }),
    Student.collection.createIndex({ normalizedStCode: 1 }, { name: "student_normalized_code_lookup", partialFilterExpression: { normalizedStCode: { $gt: "" } } }),
    Student.collection.createIndex({ studentCode: 1 }, { name: "student_code_lookup", partialFilterExpression: { studentCode: { $gt: "" } } }),
    Student.collection.createIndex({ admissionDate: -1, stCodeNumeric: -1 }, { name: "student_admission_sort" }),
    Student.collection.createIndex({ course: 1 }, { name: "student_course" }),
    Student.collection.createIndex({ dataStatus: 1 }, { name: "student_data_status" }),
    Student.collection.createIndex({ hasFeesMapped: 1 }, { name: "student_fee_mapped" }),
    Student.collection.createIndex({ stCode: 1 }, { unique: true, name: "student_stcode_unique", partialFilterExpression: { $and: [{ stCode: { $type: "string" } }, { stCode: { $gt: "" } }] } }),
    FeePayment.collection.createIndex(
      { normalizedPaymentKey: 1 },
      { unique: true, name: "fee_payment_normalized_key_unique", partialFilterExpression: { normalizedPaymentKey: { $type: "string", $gt: "" } } }
    ),
    FeePayment.collection.createIndex({ studentId: 1, paymentDate: -1 }, { name: "fee_payment_student" }),
    FeePayment.collection.createIndex({ stCode: 1, paymentDate: -1 }, { name: "fee_payment_code_date" }),
    FeePayment.collection.createIndex({ studentId: 1 }, { name: "fee_payment_student_id" }),
    FeePayment.collection.createIndex({ syncBatchId: 1 }, { name: "fee_payment_sync_batch" }),
    ImportSession.collection.createIndex({ sessionId: 1 }, { unique: true, name: "import_session_unique" }),
    ImportConflict.collection.createIndex({ sessionId: 1, kind: 1, stCode: 1, rowNumber: 1 }, { unique: true, name: "import_conflict_unique" })
  ]);
}

export async function ensureCanonicalIndexes(): Promise<void> {
  if (ensured) return;
  if (!pending) pending = ensure().then(() => { ensured = true; }).catch(() => { pending = null; });
  await pending;
}
