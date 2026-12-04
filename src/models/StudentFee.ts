import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const itemSchema = new Schema({
  purpose: { type: String, default: "" },
  type: { type: String, default: "" },
  feeBucket: { type: String, enum: ["COURSE_FEE", "INSTITUTE_EXTRA"], default: "COURSE_FEE" },
  amount: { type: Number, default: 0, min: 0 },
  installmentMonth: { type: String, default: "" }
}, { _id: false });

const paymentSchema = new Schema({
  receiptNo: { type: String, default: "" },
  normalizedMrNo: { type: String, default: "", index: true },
  paymentDate: { type: Date, default: Date.now, index: true },
  paymentMethod: { type: String, default: "Cash" },
  referenceNumber: { type: String, default: "" },
  /** UTR / online transaction reference for ONLINE payments. */
  transactionId: { type: String, default: "" },
  installmentMonth: { type: String, default: "" },
  /** Month keys (YYYY-MM) settled by this receipt. */
  paidMonths: { type: [String], default: [] },
  registrationFee: { type: Number, default: 0, min: 0 },
  labCharge: { type: Number, default: 0, min: 0 },
  lateFine: { type: Number, default: 0, min: 0 },
  note: { type: String, default: "" },
  items: { type: [itemSchema], default: [] },
  totalAmount: { type: Number, default: 0, min: 0 },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true });

const schema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  stCode: { type: String, required: true, trim: true, index: true },
  normalizedStCode: { type: String, trim: true, default: "", index: true },
  course: { type: String, default: "" },
  courseFeeTotal: { type: Number, default: 0, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  admissionFee: { type: Number, default: 0, min: 0 },
  registrationFee: { type: Number, default: 0, min: 0 },
  idCardFee: { type: Number, default: 0, min: 0 },
  installmentCount: { type: Number, default: 0, min: 0 },
  installmentAmount: { type: Number, default: 0, min: 0 },
  feeStatus: { type: String, enum: ["Paid", "Partial", "Not Paid"], default: "Not Paid" },
  payments: { type: [paymentSchema], default: [] }
}, { timestamps: true });

schema.index({ stCode: 1, course: 1 }, { unique: true });

export type StudentFeeDocument = InferSchemaType<typeof schema>;
const StudentFee = (mongoose.models.StudentFee as Model<StudentFeeDocument>) || mongoose.model("StudentFee", schema);
export default StudentFee;
