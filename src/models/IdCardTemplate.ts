import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const fieldSchema = new Schema({
  key: { type: String, required: true, trim: true },
  label: { type: String, required: true, trim: true },
  x: { type: Number, required: true, min: 0, max: 100 },
  y: { type: Number, required: true, min: 0, max: 100 },
  width: { type: Number, required: true, min: 1, max: 100 },
  fontSize: { type: Number, required: true, min: 6, max: 48, default: 12 },
  color: { type: String, default: "#111827", match: /^#[0-9a-fA-F]{6}$/ },
  weight: { type: String, enum: ["normal", "bold"], default: "normal" },
  align: { type: String, enum: ["left", "center", "right"], default: "left" },
  visible: { type: Boolean, default: true }
}, { _id: false });

const schema = new Schema({
  key: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  courseMatcher: { type: String, required: true, trim: true },
  background: { type: String, required: true, trim: true },
  width: { type: Number, default: 638, min: 300, max: 2400 },
  height: { type: Number, default: 1011, min: 500, max: 3600 },
  photo: { x: { type: Number, default: 9 }, y: { type: Number, default: 27 }, width: { type: Number, default: 28 }, height: { type: Number, default: 28 } },
  fields: { type: [fieldSchema], default: [] },
  active: { type: Boolean, default: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true, strict: "throw" });

export type IdCardTemplateDocument = InferSchemaType<typeof schema>;
const IdCardTemplate = (mongoose.models.IdCardTemplate as Model<IdCardTemplateDocument>) || mongoose.model<IdCardTemplateDocument>("IdCardTemplate", schema);
export default IdCardTemplate;
