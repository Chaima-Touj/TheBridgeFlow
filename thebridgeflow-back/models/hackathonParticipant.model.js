import mongoose from "mongoose";

const hackathonParticipantSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required() { return this.source === "form"; },
    trim: true,
    maxlength: 161,
    default: "",
  },
  phone: {
    type: String,
    required() { return this.source === "form"; },
    trim: true,
    maxlength: 32,
    default: "",
  },
  email: { type: String, trim: true, lowercase: true, maxlength: 254, default: "" },
  educationLevel: { type: String, trim: true, maxlength: 120, default: "" },
  university: { type: String, trim: true, maxlength: 160, default: "" },
  eventName: { type: String, trim: true, maxlength: 200, default: "" },
  prizeDescription: { type: String, trim: true, maxlength: 500, default: "" },
  prizeAmount: { type: String, trim: true, maxlength: 80, default: "" },
  source: { type: String, enum: ["form", "admin-entry"], default: "form" },
}, { timestamps: true });

hackathonParticipantSchema.index({ createdAt: -1 });
hackathonParticipantSchema.index({ email: 1 });

export default mongoose.model("HackathonParticipant", hackathonParticipantSchema);
