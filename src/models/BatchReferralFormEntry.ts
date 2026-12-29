import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * Additive manual "Referral Form Collected" entry captured from Batch Sheet.
 * Never stores or mutates fees/payments/attendance.
 */
const schema = new Schema(
  {
    batchId: { type: Schema.Types.ObjectId, ref: "Batch", default: null, index: true },
    batchCode: { type: String, default: "", trim: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", default: null, index: true },
    stCode: { type: String, default: "", trim: true, index: true },
    facultyId: { type: Schema.Types.ObjectId, ref: "Employee", default: null, index: true },
    facultyName: { type: String, default: "", trim: true },
    dateIST: { type: String, required: true, trim: true, index: true }, // YYYY-MM-DD
    monthKey: { type: String, required: true, trim: true, index: true }, // YYYY-MM
    count: { type: Number, default: 1, min: 0 },
    note: { type: String, default: "", trim: true, maxlength: 500 },
    createdByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, strict: "throw" }
);

schema.index({ dateIST: 1, batchId: 1 });
schema.index({ monthKey: 1, facultyId: 1 });

export type BatchReferralFormEntryDocument = InferSchemaType<typeof schema>;
const BatchReferralFormEntry =
  (mongoose.models.BatchReferralFormEntry as Model<BatchReferralFormEntryDocument>) ||
  mongoose.model<BatchReferralFormEntryDocument>("BatchReferralFormEntry", schema);
export default BatchReferralFormEntry;
