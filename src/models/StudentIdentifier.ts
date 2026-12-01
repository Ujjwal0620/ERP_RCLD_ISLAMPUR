import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const schema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  code: { type: String, required: true, trim: true, uppercase: true },
  normalizedCode: { type: String, required: true, unique: true, index: true },
  type: { type: String, enum: ["LEGACY_STUDENT", "REGISTRATION", "FORM", "ADMISSION", "OTHER"], required: true },
  source: { type: String, enum: ["MANUAL", "IMPORT", "MIGRATION"], default: "MANUAL" },
  isPrimary: { type: Boolean, default: false }
}, { timestamps: true, strict: "throw" });

schema.index({ studentId: 1, isPrimary: 1 });

export type StudentIdentifierDocument = InferSchemaType<typeof schema>;
const StudentIdentifier = (mongoose.models.StudentIdentifier as Model<StudentIdentifierDocument>) || mongoose.model<StudentIdentifierDocument>("StudentIdentifier", schema);
export default StudentIdentifier;
