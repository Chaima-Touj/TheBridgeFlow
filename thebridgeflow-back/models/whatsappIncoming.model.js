import mongoose from "mongoose";

const whatsappIncomingSchema = new mongoose.Schema({
  wamid: { type: String, required: true, unique: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  phone: { type: String, required: true, match: /^216\d{8}$/ },
  text: { type: String, default: "", maxlength: 4096 },
  messageType: { type: String, default: "text", maxlength: 40 },
  receivedAt: { type: Date, required: true },
}, { timestamps: true, collection: "whatsapp_incoming" });

whatsappIncomingSchema.index({ receivedAt: -1 });

export default mongoose.model("WhatsAppIncoming", whatsappIncomingSchema);
