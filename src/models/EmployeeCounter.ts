import mongoose, { Schema, type Model } from "mongoose";

type Counter = {
  _id: string;
  seq: number;
};

const schema = new Schema<Counter>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0, min: 0 },
  },
  { collection: "employee_counters", strict: "throw" },
);

const EmployeeCounter =
  (mongoose.models.EmployeeCounter as Model<Counter>) ||
  mongoose.model<Counter>("EmployeeCounter", schema);

export default EmployeeCounter;
