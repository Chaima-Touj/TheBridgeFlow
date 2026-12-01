import mongoose from "mongoose";

const studentWorkDownloadSchema = new mongoose.Schema({
  work: { type: mongoose.Schema.Types.ObjectId, ref: "StudentWork", required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  // Snapshot for the admin audit table if a work or account is later removed.
  workTitle: { type: String, default: "" },
  workKind: { type: String, enum: ["presentation", "report", ""], default: "" },
  reportType: { type: String, enum: ["stage", "pfe", ""], default: "" },
  userName: { type: String, default: "" },
  userEmail: { type: String, default: "" },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: "studentworkdownloads" });

studentWorkDownloadSchema.index({ work: 1, createdAt: -1 });
studentWorkDownloadSchema.index({ user: 1, createdAt: -1 });

export default mongoose.models.StudentWorkDownload || mongoose.model("StudentWorkDownload", studentWorkDownloadSchema);
