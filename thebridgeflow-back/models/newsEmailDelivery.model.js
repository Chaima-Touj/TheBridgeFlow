import mongoose from "mongoose";

// Un e-mail « nouvelle actualité » par destinataire : étudiants et abonnés
// newsletter dans la même file, une seule fois par adresse grâce à l'index
// unique (news, email). Les étudiants sont mis en file en premier : une
// adresse à la fois étudiante et abonnée reçoit la version étudiant.
const newsEmailDeliverySchema = new mongoose.Schema({
  news: { type: mongoose.Schema.Types.ObjectId, ref: "News", required: true },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  recipientType: { type: String, enum: ["student", "subscriber"], required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  subscriber: { type: mongoose.Schema.Types.ObjectId, ref: "NewsletterSubscriber", default: null },
  language: { type: String, enum: ["fr", "en", "ar"], default: "fr" },
  status: {
    type: String,
    enum: ["pending", "sending", "sent", "failed", "skipped"],
    default: "pending",
  },
  attempts: { type: Number, default: 0, min: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  claimedAt: { type: Date, default: null },
  // Posé juste avant la transmission SMTP : un envoi interrompu après ce point
  // a peut-être été reçu, il n'est donc jamais renvoyé automatiquement.
  sendStartedAt: { type: Date, default: null },
  // Reports dus à une panne SMTP globale (sans consommer d'essai), bornés.
  smtpDeferrals: { type: Number, default: 0, min: 0 },
  sentAt: { type: Date, default: null },
  skipReason: { type: String, default: "", maxlength: 80 },
  lastError: { type: String, default: "", maxlength: 500 },
}, { timestamps: true, collection: "news_email_deliveries" });

newsEmailDeliverySchema.index({ news: 1, email: 1 }, { unique: true });
newsEmailDeliverySchema.index({ status: 1, nextAttemptAt: 1 });
newsEmailDeliverySchema.index({ sentAt: 1 }, { partialFilterExpression: { sentAt: { $type: "date" } } });

export default mongoose.model("NewsEmailDelivery", newsEmailDeliverySchema);
