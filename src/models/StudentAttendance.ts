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
    // Legacy-safety: an older collection had a unique index on
    // (studentId, date, subject). Batch-sheet docs do not track a single
    // student (membership lives in records[].studentId), so new inserts store
    // the batch id here to keep that legacy index satisfied and prevent E11000
    // when two batches are marked on the same date. Never used for membership.
    studentId: { type: Schema.Types.ObjectId, ref: "Batch", default: null },
    batchCode: { type: String, default: "", trim: true, index: true },
    batchName: { type: String, default: "", trim: true },
    date: { type: String, required: true, trim: true, index: true }, // YYYY-MM-DD
    dateIST: { type: String, default: "", trim: true, index: true }, // additive alias (YYYY-MM-DD IST)
    monthKey: { type: String, default: "", trim: true, index: true }, // YYYY-MM
    subject: { type: String, default: "", trim: true, maxlength: 160 },
    sessionNote: { type: String, default: "", trim: true, maxlength: 500 },
    records: { type: [recordSchema], default: [] },
    markedByEmployeeId: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    markedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    markedByName: { type: String, default: "", trim: true, maxlength: 160 },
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
