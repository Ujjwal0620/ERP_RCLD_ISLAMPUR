import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const permissionOverrideSchema = new Schema({
  allow: { type: [String], default: [] },
  deny: { type: [String], default: [] },
}, { _id: false });

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  employeeCode: { type: String, trim: true, uppercase: true, sparse: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  // Additive: OFFICE_ADMIN added; legacy docs with missing/unknown role are normalized in auth/rbac.
  role: { type: String, enum: ["SUPER_ADMIN", "OFFICE_ADMIN", "EMPLOYEE"], required: true, default: "EMPLOYEE", index: true },
  status: { type: String, enum: ["ACTIVE", "DISABLED"], default: "ACTIVE", index: true },
  // Legacy permissions field preserved for backward compat.
  permissions: { type: [String], default: [] },
  // Additive RBAC fields
  employeeId: { type: Schema.Types.ObjectId, ref: "Employee", default: null, index: true },
  isActive: { type: Boolean, default: true, index: true },
  mustChangePassword: { type: Boolean, default: false },
  permissionOverrides: { type: permissionOverrideSchema, default: () => ({ allow: [], deny: [] }) },
  tokenVersion: { type: Number, default: 0 },
  sessionVersion: { type: Number, default: 0 }, // legacy; kept in sync with tokenVersion
  lastLoginAt: { type: Date },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true, strict: "throw" });

userSchema.index({ role: 1, status: 1 });
userSchema.index({ employeeId: 1 }, { sparse: true });
export type UserDocument = InferSchemaType<typeof userSchema>;
const User = (mongoose.models.User as Model<UserDocument>) || mongoose.model<UserDocument>("User", userSchema);
export default User;
