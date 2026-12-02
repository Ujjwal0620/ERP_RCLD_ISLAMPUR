import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const schema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  stCode: { type: String, required: true, trim: true, index: true },
  monthKey: { type: String, required: true, trim: true, match: /^\d{4}-\d{2}$/ },
  amount: { type: Number, required: true, min: 0 },
  reason: { type: String, required: true, trim: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true, collection: "fee_waivers" });

schema.index({ studentId: 1, monthKey: 1 }, { unique: true, name: "fee_waiver_student_month_unique" });

export type FeeWaiverDocument = InferSchemaType<typeof schema>;
const FeeWaiver = (mongoose.models.FeeWaiver as Model<FeeWaiverDocument>) ||
  mongoose.model("FeeWaiver", schema);
export default FeeWaiver;
