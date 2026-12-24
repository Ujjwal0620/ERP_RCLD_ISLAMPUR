import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const breakSchema = new Schema({
  start: { type: Date, default: null },
  end: { type: Date, default: null },
  reason: { type: String, default: "Break", trim: true },
  minutes: { type: Number, default: 0 },
}, { _id: false });

const outTimeSchema = new Schema({
  start: { type: Date, default: null },
  end: { type: Date, default: null },
  minutes: { type: Number, default: 0 },
  reason: { type: String, default: "", trim: true },
  type: { type: String, enum: ["Personal", "Official"], default: "Personal" },
}, { _id: false });

const schema = new Schema({
  employeeId: { type: Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
  employeeCode: { type: String, default: "", trim: true, index: true },
  employeeName: { type: String, default: "", trim: true },
  date: { type: String, required: true, index: true }, // YYYY-MM-DD IST
  punchIn: { type: Date, default: null },
  punchOut: { type: Date, default: null },
  breaks: { type: [breakSchema], default: [] },
  outTimes: { type: [outTimeSchema], default: [] },
  status: { type: String, enum: ["Present", "Absent", "Leave", "Half Day", "Holiday"], default: "Present" },
  remarks: { type: String, default: "", trim: true },
  totalMinutes: { type: Number, default: 0 },
  workMinutes: { type: Number, default: 0 },
  overtimeMinutes: { type: Number, default: 0 },
  lateMinutes: { type: Number, default: 0 },
  earlyLeaveMinutes: { type: Number, default: 0 },
  source: { type: String, enum: ["SELF", "ADMIN", "SYSTEM"], default: "SELF" },
  createdBy: { type: String, default: "" },
  updatedBy: { type: String, default: "" },
}, { timestamps: true, strict: false }); // strict:false to tolerate any legacy fields

schema.index({ employeeId: 1, date: 1 }, { unique: true });
schema.index({ date: 1, status: 1 });

export type EmployeeAttendanceDocument = InferSchemaType<typeof schema>;
const EmployeeAttendance = (mongoose.models.EmployeeAttendance as Model<EmployeeAttendanceDocument>) || mongoose.model<EmployeeAttendanceDocument>("EmployeeAttendance", schema);
export default EmployeeAttendance;
