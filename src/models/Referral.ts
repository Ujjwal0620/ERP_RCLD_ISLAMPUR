import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema({
  name: { type: String, required: true, trim: true },
  normalizedName: { type: String, required: true, trim: true, lowercase: true, index: true },
  marketingEmployeeId: { type: String, required: true, trim: true, index: true },
  marketingEmployeeObjectId: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
  marketingEmployeeName: { type: String, required: true, trim: true },
  phone: { type: String, default: "", trim: true },
  status: { type: String, enum: ["Active", "Inactive"], default: "Active", index: true },
  notes: { type: String, default: "", trim: true },
  createdBy: { type: String, default: "" },
  updatedBy: { type: String, default: "" },
}, { timestamps: true, strict: "throw" });

schema.index({ marketingEmployeeId: 1, normalizedName: 1 }, { unique: true, name: "referral_employee_name_unique" });

export type ReferralDocument = InferSchemaType<typeof schema>;
const Referral = (mongoose.models.Referral as Model<ReferralDocument>) || mongoose.model<ReferralDocument>("Referral", schema);
export default Referral;
