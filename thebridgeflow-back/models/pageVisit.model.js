import mongoose from "mongoose";
import { TRACK_FIELD_MAX_LENGTH } from "../utils/trackingPath.js";

const pageVisitSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: false,
  },
  // Chemin déjà validé et masqué par routes/track.routes.js (jetons, email).
  path: {
    type: String,
    required: true,
    maxlength: TRACK_FIELD_MAX_LENGTH,
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
});

// Index pour des requêtes de comptage efficaces par path
pageVisitSchema.index({ path: 1 });
// Visites par jour (admin) : filtre sur les 30 derniers jours sans parcourir
// toute la collection.
pageVisitSchema.index({ timestamp: -1 });

const PageVisit = mongoose.model("PageVisit", pageVisitSchema);

export default PageVisit;

