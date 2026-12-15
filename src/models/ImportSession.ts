import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const countsSchema = new Schema({
  studentRows: { type: Number, default: 0 },
  feeRows: { type: Number, default: 0 },
  inserted: { type: Number, default: 0 },
  updated: { type: Number, default: 0 },
  duplicatesMerged: { type: Number, default: 0 },
  matchedFees: { type: Number, default: 0 },
  orphanFees: { type: Number, default: 0 },
  warnings: { type: Number, default: 0 },
  conflicts: { type: Number, default: 0 },
  invalidRows: { type: Number, default: 0 },
  unmatchedFeesSkipped: { type: Number, default: 0 },
  staleStudentsDeleted: { type: Number, default: 0 },
  staleFeesDeleted: { type: Number, default: 0 },
  staleDependentsDeleted: { type: Number, default: 0 }
}, { _id: false });

const schema = new Schema({
  sessionId: { type: String, required: true, unique: true, index: true },
  fileName: { type: String, required: true },
  mode: { type: String, enum: ["UPSERT", "SYNC"], default: "UPSERT" },
  status: { type: String, enum: ["RUNNING", "PAUSED", "FINALIZING", "CANCELLED", "FINALIZED", "FAILED"], default: "RUNNING", index: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  counts: { type: countsSchema, default: () => ({}) },
  stCodes: { type: [String], default: [] },
  /** St_Codes seen only on payment rows of a fee-only workbook. */
  feeStCodes: { type: [String], default: [] },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
  durationMs: { type: Number, default: 0 },
  importErrors: { type: [String], default: [] },
  preflight: { type: Schema.Types.Mixed, default: () => ({}) }
}, { timestamps: true });

export type ImportSessionDocument = InferSchemaType<typeof schema>;
const ImportSession = (mongoose.models.ImportSession as Model<ImportSessionDocument>) || mongoose.model("ImportSession", schema);
export default ImportSession;
