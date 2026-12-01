import mongoose, { Schema, type Model } from "mongoose";

type Counter = { _id: string; lastIssuedNumber: number };
const schema = new Schema<Counter>({
  _id: { type: String },
  lastIssuedNumber: { type: Number, default: 0, min: 0 }
}, { collection: "id_card_counters", strict: "throw" });

const IdCardCounter = (mongoose.models.IdCardCounter as Model<Counter>) || mongoose.model<Counter>("IdCardCounter", schema);
export default IdCardCounter;
