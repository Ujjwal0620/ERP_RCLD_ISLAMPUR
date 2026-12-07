import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const schema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  courseId: { type: Schema.Types.ObjectId, ref: "Course", index: true },
  courseNameSnapshot: { type: String, required: true, trim: true },
  registrationCode: { type: String, trim: true, uppercase: true },
  batchId: { type: Schema.Types.ObjectId, ref: "Batch" },
  batchNameSnapshot: { type: String, trim: true },
  admissionDate: { type: Date },
  status: { type: String, enum: ["ACTIVE", "COMPLETED", "WITHDRAWN", "ON_HOLD"], default: "ACTIVE", index: true },
  feePlanId: { type: Schema.Types.ObjectId, ref: "FeePlan" },
  source: { type: String, enum: ["MANUAL", "IMPORT", "MIGRATION"], default: "MANUAL" },
  sourceReference: { type: String }
}, { timestamps: true, strict: "throw" });

schema.index({ studentId: 1, createdAt: -1 });
schema.index({ studentId: 1, status: 1 }, { name: "enrollment_student_status" });
schema.index({ status: 1, courseNameSnapshot: 1 }, { name: "enrollment_active_course" });
schema.index({ registrationCode: 1 }, { unique: true, sparse: true });

export type EnrollmentDocument = InferSchemaType<typeof schema>;
const Enrollment = (mongoose.models.Enrollment as Model<EnrollmentDocument>) || mongoose.model<EnrollmentDocument>("Enrollment", schema);
export default Enrollment;
