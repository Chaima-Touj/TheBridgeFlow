import mongoose from "mongoose";
import { TRACK_FIELD_MAX_LENGTH } from "../utils/trackingPath.js";

const videoViewSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: false,
  },
  // Longueurs bornées (même limite que la validation de routes/track.routes.js).
  videoIdentifier: {
    type: String,
    required: true,
    maxlength: TRACK_FIELD_MAX_LENGTH,
  },
  videoLabel: {
    type: String,
    required: true,
    maxlength: TRACK_FIELD_MAX_LENGTH,
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
});

// Index pour des requêtes de comptage efficaces par vidéo
videoViewSchema.index({ videoIdentifier: 1 });

const VideoView = mongoose.model("VideoView", videoViewSchema);

export default VideoView;

