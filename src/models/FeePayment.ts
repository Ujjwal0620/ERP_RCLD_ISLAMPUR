import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const itemSchema = new Schema({
  purpose: { type: String, default: "" },
  type: { type: String, default: "" },
  feeBucket: { type: String, enum: ["COURSE_FEE", "INSTITUTE_EXTRA"], default: "COURSE_FEE" },
  amount: { type: Number, default: 0, min: 0 },
  installmentMonth: { type: String, default: "" }
}, { _id: false });

const schema = new Schema({
  stCode: { type: String, required: true, trim: true, index: true },
  normalizedStCode: { type: String, trim: true, default: "", index: true },
  studentId: { type: Schema.Types.ObjectId, ref: "Student", default: null, index: true },
  studentNameClean: { type: String, default: "" },
  rawStudentName: { type: String, default: "" },
  course: { type: String, default: null },
  amountPaid: { type: Number, required: true, min: 0 },
  mrNo: { type: String, required: true, trim: true, default: "" },
  normalizedMrNo: { type: String, trim: true, default: "", index: true },
  normalizedPaymentKey: { type: String, trim: true, default: "" },
  financialYear: { type: String, trim: true, default: "", index: true },
  paymentDate: { type: Date, required: true, index: true },
  paymentDateKey: { type: String, trim: true, default: "", index: true },
  isMappedToStudent: { type: Boolean, default: false, index: true },
  source: { type: String, default: "EXCEL_IMPORT" },
  syncBatchId: { type: String, default: "", index: true },
  sourceFile: { type: String, default: "" },
  sourceRow: { type: Number, default: 0 },
  sessionId: { type: String, default: "" },
  feeBucket: { type: String, enum: ["COURSE_FEE", "INSTITUTE_EXTRA", "MIXED"], default: "COURSE_FEE", index: true },
  admissionFee: { type: Number, default: 0, min: 0 },
  installmentFee: { type: Number, default: 0, min: 0 },
  mainFeeTotal: { type: Number, default: 0, min: 0 },
  otherFees: {
    registrationFee: { type: Number, default: 0, min: 0 },
    labCharge: { type: Number, default: 0, min: 0 },
    lateFine: { type: Number, default: 0, min: 0 },
    idCard: { type: Number, default: 0, min: 0 },
    examFee: { type: Number, default: 0, min: 0 },
    kits: { type: Number, default: 0, min: 0 },
    certificateCorrection: { type: Number, default: 0, min: 0 },
    legacyOther: { type: Number, default: 0, min: 0 }
  },
  otherFeesTotal: { type: Number, default: 0, min: 0 },
  lateFinePaid: { type: Number, default: 0, min: 0 },
  lateFineMonthsPaid: { type: [String], default: [] },
  /** Array of month keys (YYYY-MM) that have been paid, e.g., ["2026-05", "2026-07"] */
  paidMonths: { type: [String], default: [] },
  /** UTR / online transaction reference for ONLINE payments. */
  transactionId: { type: String, default: "" },
  /** One-time registration fee captured on this receipt (kept beside otherFees for reporting). */
  registrationFee: { type: Number, default: 0, min: 0 },
  items: { type: [itemSchema], default: [] },
  breakup: {
    admissionFee: { type: Number, default: 0 },
    installment: { type: Number, default: 0 },
    courseFee: { type: Number, default: 0 },
    registrationFee: { type: Number, default: 0 },
    idCardFee: { type: Number, default: 0 },
    labCharge: { type: Number, default: 0 },
    lateFine: { type: Number, default: 0 },
    other: { type: Number, default: 0 }
  },
  amtPaid: { type: Number, default: 0, min: 0 },
  totalAmount: { type: Number, default: 0, min: 0 },
  installmentMonth: { type: String, default: "" },
  paymentMode: { type: String, default: "" },
  referenceNumber: { type: String, default: "" },
  note: { type: String, default: "" },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true, collection: "student_fee_payments" });

// MR numbers reset every financial year, so payments are keyed by
// normalizedStCode | normalizedMrNo | financialYear (never by mrNo alone).
schema.index(
  { normalizedPaymentKey: 1 },
  { unique: true, name: "fee_payment_normalized_key_unique", partialFilterExpression: { normalizedPaymentKey: { $type: "string", $gt: "" } } }
);
schema.index({ studentId: 1, paymentDate: -1 });
schema.index({ stCode: 1, paymentDate: -1 }, { name: "fee_stcode_payment_date" });
schema.index({ studentId: 1 }, { name: "fee_student_id" });
schema.index({ normalizedStCode: 1, normalizedMrNo: 1 }, { name: "fee_normalized_receipt" });
// Dashboard trends, date-range reports and the profile receipt list all read
// payments by date; the second key keeps the all-time total covered.
schema.index({ paymentDate: -1, amountPaid: 1 }, { name: "fee_payment_date_amount" });
schema.index({ normalizedStCode: 1, paymentDate: -1 }, { name: "fee_payment_normalized_code_date" });

export type FeePaymentDocument = InferSchemaType<typeof schema>;
const FeePayment = (mongoose.models.FeePayment as Model<FeePaymentDocument>) || mongoose.model("FeePayment", schema);
export default FeePayment;
