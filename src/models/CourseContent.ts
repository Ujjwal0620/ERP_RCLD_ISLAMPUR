import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const topicSchema = new Schema({
  title: { type: String, default: "" },
  type: { type: String, enum: ["THEORY", "PRACTICAL", "PROJECT"], default: "THEORY" },
  hours: { type: Number, default: 0 },
  resources: { type: [String], default: [] }
}, { _id: false });

const moduleSchema = new Schema({
  title: { type: String, default: "" },
  sequence: { type: Number, default: 0 },
  description: { type: String, default: "" },
  topics: { type: [topicSchema], default: [] }
}, { _id: false });

const schema = new Schema({
  courseCode: { type: String, required: true, trim: true, uppercase: true, index: true },
  subjectCode: { type: String, trim: true, uppercase: true, default: "", index: true },
  title: { type: String, required: true, trim: true },
  term: { type: String, default: "" },
  description: { type: String, default: "" },
  modules: { type: [moduleSchema], default: [] },
  active: { type: Boolean, default: true, index: true },
  branchId: { type: String, default: "ISLAMPUR", index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true });

schema.index({ courseCode: 1, title: 1 }, { unique: true });

export type CourseContentDocument = InferSchemaType<typeof schema>;
const CourseContent = (mongoose.models.CourseContent as Model<CourseContentDocument>) || mongoose.model("CourseContent", schema);
export default CourseContent;
