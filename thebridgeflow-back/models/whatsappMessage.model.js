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
  // Posé juste avant l'appel à Meta : un envoi interrompu après ce point a
  // peut-être été reçu, il n'est donc jamais renvoyé automatiquement.
  sendStartedAt: { type: Date, default: null },
  statusUpdatedAt: { type: Date, default: null },
  // Moment où Meta a accepté le message : sert au plafond glissant de 24 h.
  sentAt: { type: Date, default: null },
  errorCode: { type: String, default: "" },
  errorMessage: { type: String, default: "", maxlength: 1000 },
}, { timestamps: true, collection: "whatsapp_messages" });

whatsappMessageSchema.index({ news: 1, student: 1 }, { unique: true });
whatsappMessageSchema.index(
  { wamid: 1 },
  { unique: true, partialFilterExpression: { wamid: { $type: "string" } } },
);
whatsappMessageSchema.index({ status: 1, nextAttemptAt: 1 });
whatsappMessageSchema.index({ sentAt: 1 }, { partialFilterExpression: { sentAt: { $type: "date" } } });
// Fil d'une conversation de la messagerie : actualités reçues par ce numéro.
whatsappMessageSchema.index({ recipientPhone: 1, sentAt: -1 });

export default mongoose.model("WhatsAppMessage", whatsappMessageSchema);
