import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * Atomic sequence used to generate collision-free batch codes.
 *
 * The `_id` is a fixed string ("RCLD-BATCH") so the counter is a single
 * document. `$inc` is atomic in MongoDB, which removes the classic
 * "find latest then +1" race that produced duplicate batch codes.
 */
const schema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false, collection: "batch_counters" }
);

export type BatchCounterDocument = InferSchemaType<typeof schema>;
const BatchCounter = (mongoose.models.BatchCounter as Model<BatchCounterDocument>) || mongoose.model<BatchCounterDocument>("BatchCounter", schema);
export default BatchCounter;
