import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const schema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  enrollmentId: { type: Schema.Types.ObjectId, ref: "Enrollment", index: true },
  studentIdentifier: { type: String, trim: true, uppercase: true },
  kind: { type: String, enum: ["PAYMENT", "DISCOUNT", "REFUND", "REVERSAL", "ADJUSTMENT"], required: true },
  amountPaise: { type: Number, required: true, min: 1, validate: { validator: Number.isSafeInteger, message: "Amount must be integer paise" } },
  currency: { type: String, default: "INR", immutable: true },
  paidAt: { type: Date, required: true, index: true },
  receiptNumber: { type: String, trim: true },
  // Legacy values are retained so historical entries stay readable; new manual
  // receipts use only CASH or ONLINE.
  paymentMethod: { type: String, enum: ["CASH", "ONLINE", "UPI", "BANK_TRANSFER", "CARD", "CHEQUE", "DD", "OTHER", "UNKNOWN"], default: "UNKNOWN" },
  referenceNumber: { type: String, trim: true },
  note: { type: String, trim: true, maxlength: 1000 },
  source: { type: String, enum: ["MANUAL", "IMPORT", "MIGRATION"], required: true },
  sourceFile: { type: String },
  sourceRow: { type: Number },
  reversesEntryId: { type: Schema.Types.ObjectId, ref: "FeeLedgerEntry" },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true, strict: "throw" });

schema.index({ studentId: 1, paidAt: -1 });
schema.index({ receiptNumber: 1 }, { sparse: true });
schema.index({ sourceFile: 1, sourceRow: 1 }, { sparse: true, unique: true });
schema.pre("findOneAndUpdate", function () { throw new Error("Fee ledger entries are immutable; append a reversal or adjustment instead."); });
schema.pre("updateOne", function () { throw new Error("Fee ledger entries are immutable; append a reversal or adjustment instead."); });
schema.pre("updateMany", function () { throw new Error("Fee ledger entries are immutable; append a reversal or adjustment instead."); });
schema.pre("deleteOne", function () { throw new Error("Fee ledger entries cannot be deleted."); });
schema.pre("deleteMany", function () { throw new Error("Fee ledger entries cannot be deleted."); });

export type FeeLedgerEntryDocument = InferSchemaType<typeof schema>;
const FeeLedgerEntry = (mongoose.models.FeeLedgerEntry as Model<FeeLedgerEntryDocument>) || mongoose.model<FeeLedgerEntryDocument>("FeeLedgerEntry", schema);
export default FeeLedgerEntry;
