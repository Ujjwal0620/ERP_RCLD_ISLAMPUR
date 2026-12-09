import Batch from "@/models/Batch";

/**
 * The previous (JavaScript) version of the ERP stored timetable reservations in
 * a `batchslotlocks` collection. Those rows could outlive a deleted/cancelled
 * batch and then block the timetable with a false "slot already occupied" or
 * E11000 error.
 *
 * This helper only removes rows whose `batchId` is not attached to a live
 * (PLANNED/ACTIVE) batch. Rows belonging to live batches are never touched, and
 * the current app never writes to this legacy collection.
 */
export async function pruneOrphanedSlotLocks(): Promise<number> {
  const collection = Batch.db.collection("batchslotlocks");

  const exists = await collection.estimatedDocumentCount().catch(() => 0);
  if (!exists) return 0;

  const liveBatches = await Batch.find({ active: { $ne: false }, status: { $nin: ["COMPLETED", "CANCELLED"] } })
    .select("_id")
    .lean();
  const liveIds = liveBatches.map((batch) => batch._id);

  const result = await collection.deleteMany({
    $or: [
      { batchId: { $exists: false } },
      { batchId: null },
      { batchId: { $nin: liveIds } },
    ],
  }).catch(() => ({ deletedCount: 0 }));

  return Number(result?.deletedCount ?? 0);
}
