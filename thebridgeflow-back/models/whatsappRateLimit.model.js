import mongoose from "mongoose";

const whatsappRateLimitSchema = new mongoose.Schema({
  _id: { type: String, default: "graph-api" },
  nextSlotAt: { type: Date, default: new Date(0) },
}, { versionKey: false, collection: "whatsapp_rate_limits" });

export default mongoose.model("WhatsAppRateLimit", whatsappRateLimitSchema);
