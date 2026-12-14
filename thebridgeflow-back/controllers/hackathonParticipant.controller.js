import HackathonParticipant from "../models/hackathonParticipant.model.js";
import asyncHandler from "../utils/asyncHandler.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FIELDS = {
  fullName: 161,
  phone: 32,
  email: 254,
  educationLevel: 120,
  university: 160,
  eventName: 200,
  prizeDescription: 500,
  prizeAmount: 80,
};

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function normalizeParticipant(input, { requireContact = false } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("Les données du formulaire sont invalides.");
  const participant = {};
  for (const [field, maxLength] of Object.entries(FIELDS)) {
    const value = input[field] ?? "";
    if (typeof value !== "string") fail(`Le champ ${field} est invalide.`);
    const normalized = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
    if (normalized.length > maxLength) fail(`Le champ ${field} dépasse la longueur autorisée.`);
    participant[field] = normalized;
  }
  participant.email = participant.email.toLowerCase();

  if (participant.email && !EMAIL_PATTERN.test(participant.email)) fail("L’adresse e-mail est invalide.");
  if (participant.phone) {
    const digits = participant.phone.replace(/\D/g, "");
    if (digits.length < 6 || digits.length > 15) fail("Le numéro de téléphone est invalide.");
  }
  if (requireContact && (!participant.fullName || !participant.phone || !participant.email)) {
    fail("Le nom complet, le téléphone et l’adresse e-mail sont obligatoires.");
  }
  if (requireContact && !participant.email) fail("L’adresse e-mail est invalide.");
  if (requireContact && !participant.phone) fail("Le numéro de téléphone est obligatoire.");

  return participant;
}

export const submitHackathonParticipant = asyncHandler(async (req, res) => {
  const participant = normalizeParticipant(req.body, { requireContact: true });
  await HackathonParticipant.create({ ...participant, source: "form" });
  res.status(201).json({ message: "Votre formulaire a bien été envoyé." });
});

export const getHackathonParticipants = asyncHandler(async (_req, res) => {
  const participants = await HackathonParticipant.find()
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  res.json(participants);
});

export const createHackathonParticipant = asyncHandler(async (req, res) => {
  const participant = normalizeParticipant(req.body);
  const [created] = await HackathonParticipant.create([{ ...participant, source: "admin-entry" }]);
  res.status(201).json({ participant: created });
});
