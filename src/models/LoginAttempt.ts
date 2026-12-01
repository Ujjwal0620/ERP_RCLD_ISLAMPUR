import mongoose, { Schema, type Model } from "mongoose";

export interface LoginAttemptDocument {
  key: string;
  failures: number;
  windowStartedAt: Date;
  lockedUntil?: Date | null;
  expiresAt: Date;
}

const loginAttemptSchema = new Schema<LoginAttemptDocument>({
  key: { type: String, required: true, unique: true },
  failures: { type: Number, default: 0 },
  windowStartedAt: { type: Date, required: true },
  lockedUntil: { type: Date, default: null },
  expiresAt: { type: Date, required: true, expires: 0 }
}, { timestamps: true });

const LoginAttempt = (mongoose.models.LoginAttempt as Model<LoginAttemptDocument>) || mongoose.model<LoginAttemptDocument>("LoginAttempt", loginAttemptSchema);
export default LoginAttempt;
