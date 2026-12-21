import mongoose from "mongoose";

const whatsappMessageSchema = new mongoose.Schema({
  news: { type: mongoose.Schema.Types.ObjectId, ref: "News", required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  recipientPhone: { type: String, required: true, match: /^216\d{8}$/ },
  wamid: { type: String },
  status: {
    type: String,
    enum: ["pending", "sending", "sent", "delivered", "read", "failed", "skipped"],
    default: "pending",
    index: true,
  },
  attempts: { type: Number, default: 0, min: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  claimedAt: { type: Date, default: null },
  statusUpdatedAt: { type: Date, default: null },
  errorCode: { type: String, default: "" },
}, { timestamps: true, collection: "whatsapp_messages" });

whatsappMessageSchema.index({ news: 1, student: 1 }, { unique: true });
whatsappMessageSchema.index(
  { wamid: 1 },
  { unique: true, partialFilterExpression: { wamid: { $type: "string" } } },
);
whatsappMessageSchema.index({ status: 1, nextAttemptAt: 1 });

export default mongoose.model("WhatsAppMessage", whatsappMessageSchema);
