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
  createdByRole: { type: String, default: "", trim: true },
  // Additive snapshots: older log rows simply have none of these, so they stay
  // valid. They let the UI show faculty/series/schedules and the attendance
  // footprint of both batches without extra joins.
  fromFaculty: { type: String, default: "", trim: true },
  toFaculty: { type: String, default: "", trim: true },
  fromSeries: { type: [String], default: [] },
  toSeries: { type: [String], default: [] },
  fromSchedule: { type: Schema.Types.Mixed, default: null },
  toSchedule: { type: Schema.Types.Mixed, default: null },
  attendanceSnapshot: { type: Schema.Types.Mixed, default: null },
  // Additive full snapshot of all active batches at the time of dropout.
  previousBatches: { type: Schema.Types.Mixed, default: null },
}, { timestamps: true, strict: "throw" });

// Dropout register preloads the latest DROPPED_OUT row per student in bulk.
schema.index({ action: 1, studentId: 1, createdAt: -1 });
schema.index({ studentId: 1, createdAt: -1 });
schema.index({ action: 1, createdAt: -1 });
export type StudentMovementLogDocument = InferSchemaType<typeof schema>;
const StudentMovementLog = (mongoose.models.StudentMovementLog as Model<StudentMovementLogDocument>) || mongoose.model<StudentMovementLogDocument>("StudentMovementLog", schema);
export default StudentMovementLog;
