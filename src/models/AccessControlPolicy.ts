import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema({
  key: { type: String, required: true, unique: true, default: "default", index: true },
  officeAdminPermissions: { type: [String], default: [] },
  employeeDefaultPermissions: { type: [String], default: [] },
  departmentPresets: { type: Schema.Types.Mixed, default: {} },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  updatedByName: { type: String, default: "" },
}, { timestamps: true, strict: "throw" });

export type AccessControlPolicyDocument = InferSchemaType<typeof schema>;
const AccessControlPolicy = (mongoose.models.AccessControlPolicy as Model<AccessControlPolicyDocument>) || mongoose.model<AccessControlPolicyDocument>("AccessControlPolicy", schema);
export default AccessControlPolicy;
