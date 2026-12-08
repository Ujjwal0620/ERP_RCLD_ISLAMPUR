import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema({
  actorId: { type: Schema.Types.ObjectId, ref: "User" },
  actorName: { type: String, default: "" },
  actorRole: { type: String, default: "" },
  action: { type: String, required: true, trim: true },
  entityType: { type: String, required: true, trim: true, index: true },
  entityId: { type: String, default: "", index: true },
  summary: { type: String, default: "" },
  previousValues: { type: Schema.Types.Mixed, default: null },
  newValues: { type: Schema.Types.Mixed, default: null },
  reason: { type: String, default: "" }
}, { timestamps: true });

schema.index({ entityType: 1, entityId: 1, createdAt: -1 });

export type AuditLogDocument = InferSchemaType<typeof schema>;
const AuditLog = (mongoose.models.AuditLog as Model<AuditLogDocument>) || mongoose.model<AuditLogDocument>("AuditLog", schema);
export default AuditLog;
