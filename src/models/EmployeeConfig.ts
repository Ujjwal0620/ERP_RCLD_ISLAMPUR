import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: "default", index: true },
    employeeIdPrefix: { type: String, default: "EMP", trim: true },
    departments: { type: [String], default: [] },
    designations: { type: [String], default: [] },
    allowanceHeads: { type: [String], default: [] },
    deductionHeads: { type: [String], default: [] },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, strict: "throw" },
);

export type EmployeeConfigDocument = InferSchemaType<typeof schema>;

const EmployeeConfig =
  (mongoose.models.EmployeeConfig as Model<EmployeeConfigDocument>) ||
  mongoose.model<EmployeeConfigDocument>("EmployeeConfig", schema);

export default EmployeeConfig;
