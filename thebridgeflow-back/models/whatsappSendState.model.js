import mongoose from "mongoose";

// État global de l'envoi WhatsApp : une erreur qui touche tous les messages
// (token expiré, permission retirée, template introuvable…) met la file en
// pause au lieu de faire échouer chaque message. Un administrateur reprend
// l'envoi depuis le tableau de bord ; un redémarrage du serveur (nouvelle
// configuration) la reprend aussi.
const whatsappSendStateSchema = new mongoose.Schema({
  _id: { type: String, default: "cloud-api" },
  pausedAt: { type: Date, default: null },
  pauseErrorCode: { type: String, default: "", maxlength: 80 },
  pauseErrorSubcode: { type: String, default: "", maxlength: 80 },
  pauseMessage: { type: String, default: "", maxlength: 1000 },
  pauseFbtraceId: { type: String, default: "", maxlength: 200 },
  resumedAt: { type: Date, default: null },
  // Limite de débit Meta (compte / application) ou panne : toute la file
  // attend jusqu'à throttledUntil ; le délai double à chaque nouvel incident
  // (throttleLevel) et revient à zéro après un envoi réussi.
  throttledUntil: { type: Date, default: null },
  throttleLevel: { type: Number, default: 0, min: 0 },
}, { versionKey: false, collection: "whatsapp_send_state" });

export default mongoose.model("WhatsAppSendState", whatsappSendStateSchema);
