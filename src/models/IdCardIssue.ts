import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const schema = new Schema({
  idCardNumber: { type: String, required: true, trim: true, unique: true, index: true },
  idCardSerial: { type: Number, index: true },
  studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, unique: true, index: true },
  masterStudentId: { type: Schema.Types.ObjectId, ref: "StudentMaster", index: true },
  formNo: { type: String, trim: true },
  regnNo: { type: String, trim: true, index: true },
  applicantName: { type: String, trim: true, index: true },
  photoUrl: { type: String },
  photoVersion: { type: Number, default: 0 },
  course: { type: String, trim: true },
  cardCategory: { type: String, enum: ["Diploma", "Coding for Kids"], required: true, index: true },
  templateName: { type: String, trim: true },
  batch: { type: String, trim: true },
  mobile: { type: String, trim: true },
  issuedAt: { type: Date, index: true },
  lastDownloadedAt: { type: Date },
  status: { type: String, enum: ["Downloaded"], default: "Downloaded", index: true }
}, { collection: "idCardIssues", timestamps: true, strict: "throw" });

export type IdCardIssueDocument = InferSchemaType<typeof schema>;
const IdCardIssue = (mongoose.models.IdCardIssue as Model<IdCardIssueDocument>) || mongoose.model<IdCardIssueDocument>("IdCardIssue", schema);
export default IdCardIssue;
