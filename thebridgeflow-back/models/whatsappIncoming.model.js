import mongoose from "mongoose";

const whatsappIncomingSchema = new mongoose.Schema({
  wamid: { type: String, required: true, unique: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  phone: { type: String, required: true, match: /^216\d{8}$/ },
  text: { type: String, default: "", maxlength: 4096 },
  messageType: { type: String, default: "text", maxlength: 40 },
  optOut: { type: Boolean, default: false },
  // Rôle dans le consentement (STOP, Oui / Non à la confirmation…).
  consentReply: {
    type: String,
    enum: ["opt_out", "confirm_yes", "confirm_no", "yes_word", "no_word", null],
    default: null,
  },
  // Réponse WhatsApp envoyée à ce message : posée avant l'envoi, elle empêche
  // un webhook rejoué de répondre deux fois.
  replySentAt: { type: Date, default: null },
  // wamid de cette réponse : ses statuts webhook (sent, failed…) sont reconnus.
  replyWamid: { type: String, default: undefined },
  // Message de consentement déjà traité (idempotence des webhooks rejoués) et
  // son issue (pending, opted_out, kept…).
  consentHandledAt: { type: Date, default: null },
  consentOutcome: { type: String, default: "", maxlength: 40 },
  // Message déjà inscrit dans la messagerie admin (conversation, non lus, cloche).
  inboxRecordedAt: { type: Date, default: null },
  receivedAt: { type: Date, required: true },
}, { timestamps: true, collection: "whatsapp_incoming" });

whatsappIncomingSchema.index({ receivedAt: -1 });
whatsappIncomingSchema.index({ phone: 1, receivedAt: -1 });
whatsappIncomingSchema.index(
  { replyWamid: 1 },
  { partialFilterExpression: { replyWamid: { $type: "string" } } },
);

export default mongoose.model("WhatsAppIncoming", whatsappIncomingSchema);
