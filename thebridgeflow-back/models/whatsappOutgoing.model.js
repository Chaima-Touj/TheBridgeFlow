import mongoose from "mongoose";

/* ── Messages WhatsApp envoyés hors campagnes d'actualités ───────────────────
   - text     : réponse libre d'un administrateur (fenêtre de 24 h ouverte) ;
   - template : modèle approuvé envoyé par un administrateur ;
   - auto     : réponse automatique du parcours de désinscription (question
                Oui / Non, « C'est noté »…).
   L'administrateur qui a répondu et la date sont enregistrés. */

const templateButtonSchema = new mongoose.Schema({
  type: { type: String, enum: ["quick_reply", "url", "phone_number"], required: true },
  text: { type: String, default: "", maxlength: 200 },
  url: { type: String, default: "", maxlength: 2000 },
}, { _id: false });

const templateSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 512 },
  language: { type: String, default: "", maxlength: 20 },
  category: { type: String, default: "", maxlength: 40 },
  buttons: { type: [templateButtonSchema], default: [] },
}, { _id: false });

const replyButtonSchema = new mongoose.Schema({
  id: { type: String, default: "", maxlength: 256 },
  title: { type: String, default: "", maxlength: 40 },
}, { _id: false });

const whatsappOutgoingSchema = new mongoose.Schema({
  phone: { type: String, required: true, match: /^216\d{8}$/ },
  // Étudiant affiché dans la conversation au moment de l'envoi.
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  kind: { type: String, enum: ["text", "template", "auto"], required: true },
  // Modèle : en-tête + corps + pied de page, variables remplacées.
  text: { type: String, default: "", maxlength: 4096 },
  template: { type: templateSchema, default: null },
  // Boutons de la question automatique (Oui / Non).
  buttons: { type: [replyButtonSchema], default: [] },
  // Clé d'idempotence choisie par le navigateur : un double clic ou un
  // nouvel essai après une coupure réseau n'envoie jamais deux fois.
  clientId: { type: String, default: undefined, maxlength: 64 },
  wamid: { type: String, default: undefined },
  status: {
    type: String,
    enum: ["sending", "sent", "delivered", "read", "failed"],
    default: "sending",
  },
  statusUpdatedAt: { type: Date, default: null },
  sentAt: { type: Date, default: null },
  sendStartedAt: { type: Date, default: null },
  errorCode: { type: String, default: "", maxlength: 80 },
  errorMessage: { type: String, default: "", maxlength: 1000 },
  // Délai dépassé / connexion coupée : le message a peut-être été reçu (jamais renvoyé).
  uncertain: { type: Boolean, default: false },
  sentBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  sentByName: { type: String, default: "", maxlength: 200 },
}, { timestamps: true, collection: "whatsapp_outgoing" });

whatsappOutgoingSchema.index({ phone: 1, createdAt: -1 });
whatsappOutgoingSchema.index({ phone: 1, updatedAt: -1 });
whatsappOutgoingSchema.index({ kind: 1, sentAt: 1 });
whatsappOutgoingSchema.index(
  { phone: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: "string" } } },
);
whatsappOutgoingSchema.index(
  { wamid: 1 },
  { unique: true, partialFilterExpression: { wamid: { $type: "string" } } },
);
// Balayage des envois interrompus (restés « sending »).
whatsappOutgoingSchema.index(
  { sendStartedAt: 1 },
  { partialFilterExpression: { status: "sending" } },
);

export default mongoose.model("WhatsAppOutgoing", whatsappOutgoingSchema);
