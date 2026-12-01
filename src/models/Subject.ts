import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const chapterSchema = new Schema({
  title: { type: String, default: "" },
  sequence: { type: Number, default: 0 },
  description: { type: String, default: "" },
  topics: { type: [String], default: [] },
  estimatedHours: { type: Number, default: 0 }
}, { _id: false });

const schema = new Schema({
  code: { type: String, required: true, trim: true, uppercase: true, unique: true, index: true, maxlength: 40 },
  name: { type: String, required: true, trim: true, maxlength: 180 },
  courseCode: { type: String, trim: true, uppercase: true, default: "", index: true },
  description: { type: String, default: "" },
  chapters: { type: [chapterSchema], default: [] },
  requiredSkills: { type: [String], default: [] },
  active: { type: Boolean, default: true, index: true },
  branchId: { type: String, default: "ISLAMPUR", index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true });

export type SubjectDocument = InferSchemaType<typeof schema>;
const Subject = (mongoose.models.Subject as Model<SubjectDocument>) || mongoose.model("Subject", schema);
export default Subject;
