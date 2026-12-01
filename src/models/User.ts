import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  employeeCode: { type: String, trim: true, uppercase: true, sparse: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["SUPER_ADMIN", "EMPLOYEE"], required: true, default: "EMPLOYEE", index: true },
  status: { type: String, enum: ["ACTIVE", "DISABLED"], default: "ACTIVE", index: true },
  permissions: { type: [String], default: [] },
  sessionVersion: { type: Number, default: 0 },
  lastLoginAt: { type: Date },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true, strict: "throw" });

userSchema.index({ role: 1, status: 1 });
export type UserDocument = InferSchemaType<typeof userSchema>;
const User = (mongoose.models.User as Model<UserDocument>) || mongoose.model<UserDocument>("User", userSchema);
export default User;
