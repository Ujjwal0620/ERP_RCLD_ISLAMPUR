import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";
import {
  DEFAULT_LATE_FINE_AMOUNT_PER_MONTH,
  DEFAULT_LATE_FINE_CUTOFF_DAY,
  OTHER_FEE_HEADS,
} from "@/lib/fees/fee-ledger";

const headSchema = new Schema({
  key: { type: String, required: true, trim: true },
  label: { type: String, required: true, trim: true },
  active: { type: Boolean, default: true },
  order: { type: Number, default: 0 },
}, { _id: false });

const schema = new Schema({
  key: { type: String, required: true, unique: true, default: "default", index: true },
  lateFineAmountPerMonth: { type: Number, default: DEFAULT_LATE_FINE_AMOUNT_PER_MONTH, min: 0 },
  lateFineCutoffDay: { type: Number, default: DEFAULT_LATE_FINE_CUTOFF_DAY, min: 1, max: 31 },
  otherFeeHeads: {
    type: [headSchema],
    default: () => OTHER_FEE_HEADS.map((head, index) => ({
      key: head.key,
      label: head.label,
      active: true,
      order: index + 1,
    })),
  },
}, { timestamps: true, collection: "fee_settings" });

export type FeeSettingsDocument = InferSchemaType<typeof schema>;
const FeeSettings = (mongoose.models.FeeSettings as Model<FeeSettingsDocument>) ||
  mongoose.model("FeeSettings", schema);
export default FeeSettings;
