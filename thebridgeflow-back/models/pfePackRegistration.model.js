import mongoose from "mongoose";
import { REQUEST_STATUSES } from "../utils/requestStatuses.js";
import { DEFAULT_PFE_PACK_PROGRAM, PFE_PACK_PROGRAMS } from "../utils/validatePfePackRegistration.js";

const pfePackRegistrationSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required() { return this.source !== "pdf-import"; },
    trim: true,
    maxlength: 161,
    default: "",
  },
  // Conservés pour lire les anciennes demandes qui utilisaient deux champs nom/prénom.
  firstName: { type: String, trim: true, maxlength: 80, default: "" },
  lastName: { type: String, trim: true, maxlength: 80, default: "" },
  phone: {
    type: String,
    required() { return this.source !== "pdf-import"; },
    trim: true,
    maxlength: 32,
    default: "",
  },
  email: { type: String, trim: true, lowercase: true, maxlength: 254, default: "", index: true },
  university: { type: String, trim: true, maxlength: 160, default: "" },
  city: { type: String, trim: true, maxlength: 100, default: "" },
  technologies: { type: [String], default: [] },
  locationMode: { type: String, enum: ["", "remote", "onsite"], default: "" },
  preferredLocation: { type: String, trim: true, maxlength: 200, default: "" },
  subject: { type: String, trim: true, maxlength: 3000 },
  consentConfirmed: { type: Boolean, default: false },
  appointmentAt: { type: Date },
  appointmentTimeZone: { type: String, trim: true, maxlength: 100 },
  // Programme demandé : Pack PFE ou Summer Camp (même formulaire public). Les
  // demandes enregistrées avant l'ajout du champ n'en ont pas : elles sont
  // traitées comme « pfe-pack » (voir serializePfePackRegistration).
  program: { type: String, enum: PFE_PACK_PROGRAMS, default: DEFAULT_PFE_PACK_PROGRAM },
  source: { type: String, enum: ["form", "pdf-import", "admin-entry"], default: "form" },
  // Suivi par l'équipe (modifié uniquement par un administrateur). Les
  // demandes enregistrées avant l'ajout du suivi n'ont pas de statut : elles
  // sont traitées comme « new » (voir serializePfePackRegistration).
  status: { type: String, enum: [...REQUEST_STATUSES, "callback"], default: "new" },
  statusUpdatedAt: { type: Date, default: null },
  statusUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  contactNote: { type: String, trim: true, maxlength: 500, default: "" },
  callbackAt: { type: Date, default: null },
  callbackNote: { type: String, trim: true, maxlength: 500, default: "" },
  callbackScheduledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  callbackSentAt: { type: Date, default: null },
  callbackNextAttemptAt: { type: Date, default: null },
  callbackAttempts: { type: Number, min: 0, default: 0 },
  callbackClaimedAt: { type: Date, default: null },
}, { timestamps: true });

pfePackRegistrationSchema.index({ status: 1, createdAt: -1 });
pfePackRegistrationSchema.index({ status: 1, callbackAt: 1 });
pfePackRegistrationSchema.index({ program: 1, createdAt: -1 });

export default mongoose.model("PfePackRegistration", pfePackRegistrationSchema);
