import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const slotSchema = new Schema(
  {
    day: { type: String, required: true, trim: true },
    startTime: { type: String, required: true, trim: true },
    endTime: { type: String, required: true, trim: true },
    room: { type: String, default: "", trim: true },
    note: { type: String, default: "", trim: true },
    workArea: { type: String, default: "", trim: true }, // T1/T2/L1/L2/L3/L4 (optional, additive)
    series: { type: String, default: "", trim: true },   // A/B/C/S code (optional, additive)
    // Day-wise faculty (optional, additive). Empty means the batch-level
    // faculty teaches this slot.
    facultyId: { type: String, default: "", trim: true },
    facultyName: { type: String, default: "", trim: true }
  },
  { _id: false }
);

const schema = new Schema(
  {
    code: { type: String, required: true, trim: true, uppercase: true, unique: true, index: true, maxlength: 40 },
    // Legacy compatibility: the older app keyed batches by `batchCode` inside a
    // branch and left unique indexes on the collection. Writing both fields
    // keeps those indexes satisfied so a second batch can never fail with
    // E11000 on a missing `batchCode`.
    branchId: { type: String, default: "ISLAMPUR", trim: true },
    batchCode: { type: String, default: "", trim: true, uppercase: true, maxlength: 40 },
    // Legacy timetable reservations used these snapshots. They are additive and
    // help old reports/imports keep working; nothing reads them as authority.
    series: { type: [String], default: [] },
    slotKeys: { type: [String], default: [] },
    name: { type: String, required: true, trim: true, maxlength: 180 },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", index: true },
    courseCode: { type: String, default: "", trim: true, uppercase: true, index: true },
    courseName: { type: String, default: "", trim: true, maxlength: 180 },
    facultyId: { type: Schema.Types.ObjectId, ref: "Employee", index: true },
    // Additive legacy/secondary faculty array (safe on older documents).
    facultyIds: { type: [{ type: Schema.Types.ObjectId, ref: "Employee" }], default: [] },
    facultyName: { type: String, default: "", trim: true, maxlength: 160 },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    capacity: { type: Number, default: 0, min: 0, max: 5000 },
    status: { type: String, enum: ["PLANNED", "ACTIVE", "COMPLETED", "CANCELLED"], default: "PLANNED", index: true },
    room: { type: String, default: "", trim: true, maxlength: 80 },
    notes: { type: String, default: "", trim: true, maxlength: 2000 },
    schedule: { type: [slotSchema], default: [] },
    // Additive creator metadata (never breaks existing batches)
    createdByEmployeeId: { type: Schema.Types.ObjectId, ref: "Employee", default: null, index: true },
    createdByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    active: { type: Boolean, default: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, strict: "throw" }
);

schema.index({ courseCode: 1, name: 1 });
schema.index({ status: 1, active: 1, createdAt: -1 });
schema.index({ facultyIds: 1 }, { name: "batch_faculty_ids" });
schema.index({ "schedule.facultyId": 1 }, { name: "batch_slot_faculty_id" });

export type BatchDocument = InferSchemaType<typeof schema>;
const Batch = (mongoose.models.Batch as Model<BatchDocument>) || mongoose.model<BatchDocument>("Batch", schema);
export default Batch;
