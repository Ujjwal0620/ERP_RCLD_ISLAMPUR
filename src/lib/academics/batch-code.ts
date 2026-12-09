import Batch from "@/models/Batch";
import BatchCounter from "@/models/BatchCounter";

export const BATCH_COUNTER_ID = "RCLD-BATCH";
export const BATCH_CODE_PREFIX = "RCLD-BATCH";
const MAX_ATTEMPTS = 5;

/** Parse the trailing integer of `RCLD-BATCH-123`. Returns 0 for other codes. */
export function batchCodeSequence(value: unknown): number {
  const match = /^RCLD-BATCH-(\d+)$/i.exec(String(value ?? "").trim());
  const parsed = match ? Number.parseInt(match[1], 10) : 0;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function formatBatchCode(sequence: number): string {
  return `${BATCH_CODE_PREFIX}-${String(Math.max(1, Math.trunc(sequence))).padStart(3, "0")}`;
}

/**
 * Highest sequence that has ever been used for a `RCLD-BATCH-NNN` code.
 *
 * Reads (never writes) the batch collection and, best-effort, the legacy
 * `studentbatchhistories` collection so a code that only survives in history
 * is never handed out again.
 */
async function highestUsedSequence(): Promise<number> {
  let max = 0;

  const [batchDocs, historyDocs] = await Promise.all([
    Batch.aggregate([
      { $match: { $or: [{ code: /^RCLD-BATCH-\d+$/i }, { batchCode: /^RCLD-BATCH-\d+$/i }] } },
      {
        $project: {
          sequence: {
            $let: {
              vars: {
                code: {
                  $cond: [
                    { $gt: [{ $strLenCP: { $ifNull: ["$batchCode", ""] } }, 0] },
                    "$batchCode",
                    "$code",
                  ],
                },
              },
              in: { $toInt: { $substrCP: ["$$code", BATCH_CODE_PREFIX.length + 1, 12] } },
            },
          },
        },
      },
      { $sort: { sequence: -1 } },
      { $limit: 1 },
    ]).catch(() => [] as Array<{ sequence?: number }>),
    // The legacy app stored movement snapshots in this raw collection. It is
    // only read for seeding, and only when it exists.
    Batch.db
      .collection("studentbatchhistories")
      .aggregate([
        { $match: { $or: [{ batchCode: /^RCLD-BATCH-\d+$/i }, { toBatchCode: /^RCLD-BATCH-\d+$/i }] } },
        {
          $project: {
            sequence: {
              $let: {
                vars: {
                  code: {
                    $cond: [
                      { $gt: [{ $strLenCP: { $ifNull: ["$toBatchCode", ""] } }, 0] },
                      "$toBatchCode",
                      "$batchCode",
                    ],
                  },
                },
              },
              in: { $toInt: { $substrCP: ["$$code", BATCH_CODE_PREFIX.length + 1, 12] } },
            },
          },
        },
        { $sort: { sequence: -1 } },
        { $limit: 1 },
      ])
      .toArray()
      .catch(() => [] as Array<{ sequence?: number }>),
  ]);

  for (const doc of [...(batchDocs as Array<{ sequence?: number }>), ...(historyDocs as Array<{ sequence?: number }>)]) {
    const value = Number(doc?.sequence);
    if (Number.isFinite(value) && value > max) max = value;
  }
  return max;
}

/**
 * Returns the next unused batch code.
 *
 * The counter is seeded once from the true numeric maximum of existing codes so
 * a deleted batch's code can never be reused. Each call then increments the
 * counter atomically and re-checks the batch collection for safety.
 */
export async function nextBatchCode(): Promise<string> {
  const existing = await BatchCounter.findById(BATCH_COUNTER_ID).select("seq").lean();
  if (!existing || Number(existing.seq || 0) === 0) {
    const seed = await highestUsedSequence();
    // Two concurrent first-requests can both try to seed the same fixed `_id`.
    // The loser sees a duplicate-key error, which is safe to ignore.
    await BatchCounter.updateOne(
      { _id: BATCH_COUNTER_ID },
      { $max: { seq: seed } },
      { upsert: true }
    ).catch((error) => {
      if (!isDuplicateKeyError(error)) throw error;
    });
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      const counter = await BatchCounter.findOneAndUpdate(
        { _id: BATCH_COUNTER_ID },
        { $inc: { seq: 1 } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      ).lean();
      const candidate = formatBatchCode(Number(counter?.seq ?? 1));
      const taken = await Batch.exists({ $or: [{ code: candidate }, { batchCode: candidate }] });
      if (!taken) return candidate;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      // Another request created the counter document first: retry the $inc.
    }
  }

  // Extremely unlikely: fall back to a timestamp-based code so creation never
  // fails because of the counter.
  return `${BATCH_CODE_PREFIX}-${Date.now().toString(36).toUpperCase()}`;
}

export function isDuplicateKeyError(error: unknown): boolean {
  return (error as { code?: number } | null)?.code === 11000;
}

/** Which unique field caused an E11000 error, in readable form. */
export function duplicateKeyFields(error: unknown): string[] {
  const keyPattern = (error as { keyPattern?: Record<string, unknown> } | null)?.keyPattern ?? {};
  const fields = Object.keys(keyPattern);
  if (fields.length) return fields;
  const message = error instanceof Error ? error.message : String(error ?? "");
  const match = /index:\s*([A-Za-z0-9_]+)/.exec(message);
  return match ? [match[1]] : [];
}
