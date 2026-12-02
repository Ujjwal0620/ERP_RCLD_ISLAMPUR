import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

/**
 * Additive staff-assigned "Others" dues (Lab Charge, Exam Fee, Kits, ID Card,
 * Registration, Certificate Correction). Existing fee documents are untouched.
 */
const schema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: "Student", default: null, index: true },
  stCode: { type: String, required: true, trim: true, index: true },
  head: {
    type: String,
    required: true,
    enum: [
      "registrationFee",
      "labCharge",
      "lateFine",
      "idCard",
      "examFee",
      "kits",
      "certificateCorrection",
    ],
    index: true,
  },
  amount: { type: Number, required: true, min: 0 },
  note: { type: String, default: "" },
  waived: { type: Boolean, default: false, index: true },
  waiverReason: { type: String, default: "" },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true, collection: "fee_charges" });

schema.index({ studentId: 1, head: 1 });

export type FeeChargeDocument = InferSchemaType<typeof schema>;
const FeeCharge = (mongoose.models.FeeCharge as Model<FeeChargeDocument>) ||
  mongoose.model("FeeCharge", schema);
export default FeeCharge;
