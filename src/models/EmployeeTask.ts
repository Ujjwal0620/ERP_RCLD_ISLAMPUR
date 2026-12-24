import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const checklistSchema = new Schema({
  text: { type: String, required: true, trim: true, maxlength: 300 },
  done: { type: Boolean, default: false },
  doneAt: { type: Date, default: null },
}, { _id: true });

const activitySchema = new Schema({
  at: { type: Date, default: Date.now },
  actorUserId: { type: String, default: "" },
  actorName: { type: String, default: "" },
  action: { type: String, default: "" },
  note: { type: String, default: "" },
}, { _id: false });

const schema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 300 },
  description: { type: String, default: "", trim: true, maxlength: 4000 },
  category: { type: String, default: "General", trim: true, maxlength: 120 },
  priority: { type: String, enum: ["LOW", "MEDIUM", "HIGH", "URGENT"], default: "MEDIUM", index: true },

  assignedToEmployeeId: { type: Schema.Types.ObjectId, ref: "Employee", default: null, index: true },
  assignedToName: { type: String, default: "", trim: true },
  assignedToEmployeeCode: { type: String, default: "", trim: true },
  assignedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  assignedByName: { type: String, default: "", trim: true },
  assignmentScope: { type: String, enum: ["INDIVIDUAL", "DEPARTMENT", "ALL_EMPLOYEES"], default: "INDIVIDUAL" },
  department: { type: String, default: "", trim: true },

  taskDate: { type: String, required: true, trim: true, index: true }, // YYYY-MM-DD IST
  startTime: { type: String, default: "", trim: true },
  endTime: { type: String, default: "", trim: true },
  allDay: { type: Boolean, default: true },
  dueAt: { type: Date, default: null },

  recurrence: { type: String, enum: ["NONE", "DAILY", "WEEKLY", "MONTHLY"], default: "NONE" },
  recurrenceGroupId: { type: String, default: "", trim: true, index: true },

  status: { type: String, enum: ["PENDING", "IN_PROGRESS", "COMPLETED", "ON_HOLD", "CANCELLED"], default: "PENDING", index: true },
  checklist: { type: [checklistSchema], default: [] },
  employeeRemark: { type: String, default: "", trim: true, maxlength: 2000 },
  adminRemark: { type: String, default: "", trim: true, maxlength: 2000 },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  verifiedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  verifiedByName: { type: String, default: "", trim: true },
  verifiedAt: { type: Date, default: null },

  activityLog: { type: [activitySchema], default: [] },
  isDeleted: { type: Boolean, default: false, index: true },
}, { timestamps: true, strict: "throw" });

schema.index({ assignedToEmployeeId: 1, taskDate: -1, status: 1 });
schema.index({ taskDate: -1, status: 1, isDeleted: 1 });
schema.index({ assignedToEmployeeId: 1, status: 1, taskDate: 1 });

export type EmployeeTaskDocument = InferSchemaType<typeof schema>;
const EmployeeTask = (mongoose.models.EmployeeTask as Model<EmployeeTaskDocument>) || mongoose.model<EmployeeTaskDocument>("EmployeeTask", schema);
export default EmployeeTask;
