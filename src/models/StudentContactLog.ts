import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  batchId: { type: Schema.Types.ObjectId, ref: "Batch" },
  type: { type: String, enum: ["CALL", "REMARK", "FOLLOW_UP"], default: "CALL" },
  remark: { type: String, default: "", trim: true, maxlength: 1000 },
  callingRemark: { type: String, default: "", trim: true, maxlength: 1000 },
  nextFollowUpDate: { type: Date, default: null },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  createdByName: { type: String, default: "", trim: true },
}, { timestamps: true, strict: "throw" });

schema.index({ studentId: 1, createdAt: -1 });
export type StudentContactLogDocument = InferSchemaType<typeof schema>;
const StudentContactLog = (mongoose.models.StudentContactLog as Model<StudentContactLogDocument>) || mongoose.model<StudentContactLogDocument>("StudentContactLog", schema);
export default StudentContactLog;
