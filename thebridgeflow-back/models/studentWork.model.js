import mongoose from "mongoose";

const mediaSchema = new mongoose.Schema({
  provider: { type: String, enum: ["google_drive", "upload"], required: true },
  driveUrl: { type: String, default: "", trim: true },
  embedUrl: { type: String, default: "", trim: true },
  file: { type: String, default: "" },
  mimeType: { type: String, enum: ["", "application/pdf", "video/mp4", "video/webm", "video/quicktime"], default: "" },
  size: { type: Number, default: 0, min: 0 },
}, { _id: false });

const studentWorkSchema = new mongoose.Schema({
  kind: { type: String, enum: ["presentation", "report"], required: true, index: true },
  reportType: { type: String, enum: ["stage", "pfe"], required: true, default: "pfe" },
  // Titre et document obligatoires seulement pour un document publié : un
  // brouillon peut être enregistré incomplet (enregistrement automatique).
  title: { type: String, default: "", required: [function requiredWhenPublished() { return this.isPublished; }, "Le titre est obligatoire pour publier."], trim: true, maxlength: 200 },
  summary: { type: String, default: "", trim: true, maxlength: 2000 },
  university: { type: String, default: "", trim: true, maxlength: 200 },
  year: { type: Number, default: null, min: 2000, max: 2100 },
  company: { type: String, default: "", trim: true, maxlength: 200 },
  domain: { type: String, default: "", trim: true, maxlength: 120 },
  technologies: { type: [String], default: [] },
  thumbnail: { type: String, default: "" },
  media: { type: mediaSchema, required: [function requiredWhenPublished() { return this.isPublished; }, "Le document est obligatoire pour publier."] },
  isPublished: { type: Boolean, default: false, index: true },
  order: { type: Number, default: 0, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true, collection: "studentworks" });

studentWorkSchema.index({ kind: 1, isPublished: 1, order: 1, createdAt: -1 });

export default mongoose.models.StudentWork || mongoose.model("StudentWork", studentWorkSchema);
