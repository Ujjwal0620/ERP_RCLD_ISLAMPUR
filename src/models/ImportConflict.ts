import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const schema = new Schema({
  sessionId: { type: String, required: true, index: true },
  fileName: { type: String, required: true },
  kind: { type: String, enum: ["DUPLICATE_ST_CODE", "DUPLICATE_FEE", "ORPHAN_FEE", "INVALID_ROW", "NAME_MISMATCH"], required: true, index: true },
  stCode: { type: String, default: "", index: true },
  rowNumber: { type: Number, default: 0 },
  primaryName: { type: String, default: "" },
  conflictingName: { type: String, default: "" },
  details: { type: Schema.Types.Mixed, default: () => ({}) },
  status: { type: String, enum: ["OPEN", "RESOLVED", "IGNORED"], default: "OPEN", index: true },
  resolutionNote: { type: String, default: "" },
  resolvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  resolvedAt: { type: Date, default: null }
}, { timestamps: true });

schema.index({ sessionId: 1, kind: 1, stCode: 1, rowNumber: 1 }, { unique: true });
schema.index({ stCode: 1, status: 1 });

export type ImportConflictDocument = InferSchemaType<typeof schema>;
const ImportConflict = (mongoose.models.ImportConflict as Model<ImportConflictDocument>) || mongoose.model("ImportConflict", schema);
export default ImportConflict;
