import mongoose from "mongoose";

/* ── Messagerie WhatsApp de l'admin : une conversation par numéro ────────────
   Créée au premier message reçu de ce numéro (les actualités seules n'en
   créent pas). Les messages eux-mêmes restent dans leurs collections
   (whatsapp_incoming, whatsapp_messages, whatsapp_outgoing) : ce document ne
   porte que l'état de la conversation (fenêtre de 24 h, non lus, aperçu,
   étudiant affiché). */

const lastMessageSchema = new mongoose.Schema({
  direction: { type: String, enum: ["in", "out"], required: true },
  kind: { type: String, enum: ["text", "button", "media", "news", "template", "auto"], default: "text" },
  preview: { type: String, default: "", maxlength: 200 },
  // Messages envoyés uniquement (coches de la liste).
  status: { type: String, enum: ["sending", "sent", "delivered", "read", "failed", null], default: null },
  at: { type: Date, required: true },
  // Message d'origine (« in:<wamid> », « out:<_id> ») : un statut webhook
  // met à jour l'aperçu quand ce message est encore le dernier.
  ref: { type: String, default: "" },
}, { _id: false });

const whatsappConversationSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true, match: /^216\d{8}$/ },
  // Correspondance automatique par numéro (rafraîchie à chaque message reçu
  // et à l'ouverture du fil).
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  // Autres étudiants enregistrés avec le même numéro.
  otherStudents: { type: Number, default: 0, min: 0 },
  // Liaison faite par un administrateur (prioritaire sur la correspondance
  // automatique). Ne modifie jamais le numéro du profil de l'étudiant.
  linkedStudent: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  linkedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  linkedByName: { type: String, default: "", maxlength: 200 },
  linkedAt: { type: Date, default: null },
  // Dernier message REÇU de ce numéro : ouvre la fenêtre de 24 h.
  lastIncomingAt: { type: Date, default: null },
  lastIncomingWamid: { type: String, default: "" },
  // Dernier message dans un sens ou dans l'autre, hors actualités (tri de la liste).
  lastMessageAt: { type: Date, default: null },
  lastMessage: { type: lastMessageSchema, default: null },
  unreadCount: { type: Number, default: 0, min: 0 },
  lastReadAt: { type: Date, default: null },
  lastReadBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  // Dernier message reçu pour lequel le statut « lu » a été envoyé à Meta.
  readReceiptWamid: { type: String, default: "" },
  // STOP reçu d'un numéro sans étudiant : plus aucun modèle vers ce numéro.
  optedOutAt: { type: Date, default: null },
  // Derniers messages reçus déjà comptés (idempotence des webhooks rejoués).
  recentIncomingWamids: { type: [String], default: undefined, select: false },
}, { timestamps: true, collection: "whatsapp_conversations" });

whatsappConversationSchema.index({ lastMessageAt: -1 });
whatsappConversationSchema.index({ unreadCount: 1 });
whatsappConversationSchema.index({ student: 1 });
whatsappConversationSchema.index({ linkedStudent: 1 });

export default mongoose.model("WhatsAppConversation", whatsappConversationSchema);
