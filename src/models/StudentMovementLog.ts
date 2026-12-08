import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  action: { type: String, enum: ["ASSIGNED", "REMOVED", "TRANSFERRED", "DROPPED_OUT", "REJOINED"], required: true },
  fromBatchId: { type: Schema.Types.ObjectId, ref: "Batch" },
  fromBatchCode: { type: String, default: "", trim: true },
  fromBatchName: { type: String, default: "", trim: true },
  toBatchId: { type: Schema.Types.ObjectId, ref: "Batch" },
  toBatchCode: { type: String, default: "", trim: true },
  toBatchName: { type: String, default: "", trim: true },
  remark: { type: String, default: "", trim: true, maxlength: 1000 },
  effectiveDate: { type: Date, default: Date.now },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  createdByName: { type: String, default: "", trim: true },
}, { timestamps: true, strict: "throw" });

schema.index({ studentId: 1, createdAt: -1 });
schema.index({ action: 1, createdAt: -1 });
export type StudentMovementLogDocument = InferSchemaType<typeof schema>;
const StudentMovementLog = (mongoose.models.StudentMovementLog as Model<StudentMovementLogDocument>) || mongoose.model<StudentMovementLogDocument>("StudentMovementLog", schema);
export default StudentMovementLog;
