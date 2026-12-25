import mongoose from "mongoose";
import { WHATSAPP_CONSENT_ACTIONS, WHATSAPP_CONSENT_SOURCES } from "../utils/whatsappConsent.js";

// Historique du consentement WhatsApp d'un étudiant : chaque demande d'arrêt,
// confirmation, annulation, expiration, changement depuis le compte ou
// réabonnement par un administrateur (qui et quand).
const whatsappConsentEventSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  action: { type: String, enum: WHATSAPP_CONSENT_ACTIONS, required: true },
  source: { type: String, enum: WHATSAPP_CONSENT_SOURCES, required: true },
  admin: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  adminName: { type: String, default: "", maxlength: 200 },
  // Message WhatsApp de l'étudiant à l'origine de l'événement : un webhook
  // rejoué n'enregistre pas deux fois la même action.
  incomingWamid: { type: String, default: undefined },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: "whatsapp_consent_events" });

whatsappConsentEventSchema.index({ student: 1, createdAt: -1 });
whatsappConsentEventSchema.index(
  { incomingWamid: 1, action: 1, student: 1 },
  { unique: true, partialFilterExpression: { incomingWamid: { $type: "string" } } },
);

export default mongoose.model("WhatsAppConsentEvent", whatsappConsentEventSchema);
