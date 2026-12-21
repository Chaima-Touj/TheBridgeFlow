import mongoose from "mongoose";

const whatsappWebhookEventSchema = new mongoose.Schema({
  eventKey: { type: String, required: true, unique: true },
  payload: { type: mongoose.Schema.Types.Mixed, required: true, select: false },
  status: { type: String, enum: ["pending", "processing", "processed", "failed"], default: "pending", index: true },
  attempts: { type: Number, default: 0, min: 0 },
  claimedAt: { type: Date, default: null },
  nextAttemptAt: { type: Date, default: Date.now },
  lastErrorCode: { type: String, default: "" },
}, { timestamps: true, collection: "whatsapp_webhook_events" });

whatsappWebhookEventSchema.index({ status: 1, nextAttemptAt: 1 });

export default mongoose.model("WhatsAppWebhookEvent", whatsappWebhookEventSchema);
