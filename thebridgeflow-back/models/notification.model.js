import mongoose from "mongoose";

// Traduction côté client : clé stable + valeurs dynamiques (titre d'offre,
// statut brut, dates ISO…). Le titre et le message restent enregistrés en
// français (emails, recherche, anciens clients) ; les anciens documents n'ont
// pas ce champ et sont reconnus par leur texte français côté front.
const notificationI18nSchema = new mongoose.Schema(
  {
    key:    { type: String, required: true, trim: true, maxlength: 80 },
    params: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { _id: false }
);

const notificationSchema = new mongoose.Schema(
  {
    userId:  { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title:   { type: String, required: true },
    message: { type: String, required: true },
    type:    { type: String, enum: ["info", "success", "warning", "error"], default: "info" },
    isRead:  { type: Boolean, default: false },
    link:    { type: String, default: "" },
    i18n:    { type: notificationI18nSchema, default: undefined },
    // Clé d'unicité facultative (ex. une annonce par actualité et par
    // étudiant) : un lot réinséré après une interruption ne crée pas de doublon.
    dedupeKey: { type: String, default: undefined, select: false },
  },
  { timestamps: true }
);

// Index composé — toutes les requêtes filtrent par userId puis trient par date
notificationSchema.index({ userId: 1, createdAt: -1 });
// Index pour marquer comme lues rapidement
notificationSchema.index({ userId: 1, isRead: 1 });
notificationSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } },
);

export default mongoose.model("Notification", notificationSchema);
