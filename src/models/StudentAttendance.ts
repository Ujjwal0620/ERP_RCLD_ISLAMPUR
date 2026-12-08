import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const recordSchema = new Schema(
  {
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    status: { type: String, enum: ["PRESENT", "ABSENT", "LEAVE", "LATE"], default: "PRESENT" },
    remark: { type: String, default: "", trim: true, maxlength: 300 },
  },
  { _id: false }
);

const schema = new Schema(
  {
    batchId: { type: Schema.Types.ObjectId, ref: "Batch", required: true, index: true },
    batchCode: { type: String, default: "", trim: true, index: true },
    batchName: { type: String, default: "", trim: true },
    date: { type: String, required: true, trim: true, index: true }, // YYYY-MM-DD
    subject: { type: String, default: "", trim: true, maxlength: 160 },
    sessionNote: { type: String, default: "", trim: true, maxlength: 500 },
    records: { type: [recordSchema], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, strict: "throw" }
);

schema.index({ batchId: 1, date: 1, subject: 1 }, { unique: true });
schema.index({ date: -1 });

export type StudentAttendanceDocument = InferSchemaType<typeof schema>;
const StudentAttendance = (mongoose.models.StudentAttendance as Model<StudentAttendanceDocument>) || mongoose.model<StudentAttendanceDocument>("StudentAttendance", schema);
export default StudentAttendance;
