import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const schema = new Schema({
  fullName: { type: String, required: true, index: true },
  fatherName: { type: String, default: "", index: true },
  motherName: { type: String, default: "" },
  identityKey: { type: String, required: true, unique: true, index: true },
  primaryStCode: { type: String, required: true },
  currentStCode: { type: String, required: true, index: true },
  currentAdmissionDate: { type: Date },
  previousCodes: { type: [String], default: [] },
  allRegistrationCodes: { type: [String], default: [] },
  studentId: { type: Schema.Types.ObjectId, ref: "Student", index: true },
  photoUrl: { type: String, default: "" },
  signatureUrl: { type: String, default: "" },
  hasPhoto: { type: Boolean, default: false },
  photoVersion: { type: Number, default: 0 },
  enrollments: { type: [{ stCode: String, course: String, enrollmentId: Schema.Types.ObjectId, admissionDate: Date }], default: [] }
}, { timestamps: true });

export type StudentMasterDocument = InferSchemaType<typeof schema>;
const StudentMaster = (mongoose.models.StudentMaster as Model<StudentMasterDocument>) || mongoose.model("StudentMaster", schema);
export default StudentMaster;
