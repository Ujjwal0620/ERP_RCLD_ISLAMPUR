import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const SYNOPTIC_OFFICE_HEADS = [
  { key: "ADMISSION_OFFICE", label: "ADMISSION-OFFICE" },
  { key: "EXAMINATION", label: "EXAMINATION" },
  { key: "CERTIFICATE", label: "CERTIFICATE" },
  { key: "DROPOUT_BACK", label: "DROP-OUT BACK" },
  { key: "LAB_CHARGE", label: "LAB CHARGE" },
  { key: "LATE_FEE", label: "LATE FEE" },
  { key: "REGISTRATION_FEES", label: "REGISTRATION FEES" },
  { key: "ID_CARD", label: "ID CARD" },
  { key: "MCA", label: "MCA" },
  { key: "ROYALTY", label: "ROYALTY" },
] as const;

export type SynopticOfficeHeadKey =
  (typeof SYNOPTIC_OFFICE_HEADS)[number]["key"];

const headSchema = new Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    targetedStudents: { type: Number, default: 0, min: 0 },
    targetedAmount: { type: Number, default: 0, min: 0 },
    nonTargetedStudents: { type: Number, default: 0, min: 0 },
    nonTargetedAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const schema = new Schema(
  {
    month: {
      type: String,
      required: true,
      trim: true,
      unique: true,
      index: true,
    }, // YYYY-MM
    heads: { type: [headSchema], default: [] },
    updatedBy: { type: String, default: "" },
  },
  { timestamps: true, strict: "throw" },
);

export type SynopticOfficeTargetDocument = InferSchemaType<typeof schema>;

const SynopticOfficeTarget =
  (mongoose.models
    .SynopticOfficeTarget as Model<SynopticOfficeTargetDocument>) ||
  mongoose.model<SynopticOfficeTargetDocument>(
    "SynopticOfficeTarget",
    schema,
    "synoptic_office_targets",
  );

export default SynopticOfficeTarget;
