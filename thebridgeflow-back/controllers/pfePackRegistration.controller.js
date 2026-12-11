import PfePackRegistration from "../models/pfePackRegistration.model.js";
import asyncHandler from "../utils/asyncHandler.js";
import { normalizePfePackProgram, validatePfePackRegistration } from "../utils/validatePfePackRegistration.js";
import { normalizePfePackImportedContacts } from "../utils/pfePackImport.js";

function fail(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

// Identifiant MongoDB : uniquement 24 caractères hexadécimaux.
const isRegistrationId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const PFE_PACK_STATUSES = new Set(["new", "contacted", "confirmed", "callback"]);

// Champs nécessaires à la liste du tableau de bord (filtres et recherche côté client).
const LIST_FIELDS = "fullName firstName lastName email phone university city technologies locationMode preferredLocation appointmentAt appointmentTimeZone program source status statusUpdatedAt callbackAt createdAt";

// Message de confirmation affiché au visiteur, selon le programme demandé.
const SUCCESS_MESSAGES = {
  "pfe-pack": "Votre demande pour le Pack PFE a bien été envoyée.",
  "summer-camp": "Votre demande pour le Summer Camp a bien été envoyée.",
};

/* Format renvoyé au tableau de bord admin. Une demande enregistrée avant
   l'ajout du suivi n'a pas de statut : elle est renvoyée comme « new » ; avant
   l'ajout du programme, elle n'a pas de programme : « pfe-pack ».
   detail = true ajoute le sujet, l'accord et l'auteur du dernier changement
   de statut (peuplé avec { _id, name }, ou null). */
export function serializePfePackRegistration(registration, { detail = false } = {}) {
  const item = {
    _id: registration._id,
    fullName: registration.fullName || [registration.firstName, registration.lastName].filter(Boolean).join(" "),
    firstName: registration.firstName || "",
    lastName: registration.lastName || "",
    email: registration.email || "",
    phone: registration.phone || "",
    university: registration.university || "",
    city: registration.city || "",
    technologies: Array.isArray(registration.technologies) ? registration.technologies : [],
    locationMode: registration.locationMode || "",
    preferredLocation: registration.preferredLocation || "",
    appointmentAt: registration.appointmentAt || null,
    appointmentTimeZone: registration.appointmentTimeZone || "",
    program: normalizePfePackProgram(registration.program),
    source: ["pdf-import", "admin-entry"].includes(registration.source) ? registration.source : "form",
    status: PFE_PACK_STATUSES.has(registration.status) ? registration.status : "new",
    statusUpdatedAt: registration.statusUpdatedAt || null,
    callbackAt: registration.callbackAt || null,
    createdAt: registration.createdAt,
  };
  if (!detail) return item;

  const updatedBy = registration.statusUpdatedBy;
  return {
    ...item,
    subject: registration.subject || "",
    consentConfirmed: registration.consentConfirmed === true,
    contactNote: registration.contactNote || "",
    callbackNote: registration.callbackNote || "",
    callbackScheduledBy: registration.callbackScheduledBy && registration.callbackScheduledBy._id
      ? {
        _id: registration.callbackScheduledBy._id,
        name: typeof registration.callbackScheduledBy.name === "string" ? registration.callbackScheduledBy.name : "",
      }
      : null,
    statusUpdatedBy: updatedBy && updatedBy._id
      ? { _id: updatedBy._id, name: typeof updatedBy.name === "string" ? updatedBy.name : "" }
      : null,
  };
}

/* ── POST /api/pfe-pack/registrations (public, reCAPTCHA) ──────────────────
   Formulaire commun aux pages Pack PFE et Summer Camp (champ program, absent
   → « pfe-pack »). Le validateur ne garde que les champs du formulaire : le
   statut et son suivi ne peuvent jamais être fixés par le visiteur. */
export const createPfePackRegistration = asyncHandler(async (req, res) => {
  const data = validatePfePackRegistration(req.body);
  const registration = await PfePackRegistration.create(data);

  res.status(201).json({
    message: SUCCESS_MESSAGES[data.program],
    registration: { id: registration._id },
  });
});

/* ── Admin ───────────────────────────────────────────────────────────────── */
const normalizedImportPhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("216")) return digits.slice(3);
  if (digits.length === 13 && digits.startsWith("00216")) return digits.slice(5);
  return digits;
};

// POST /api/pfe-pack/registrations/import : contacts lus localement depuis un
// PDF. Ils restent identifiés comme importés et sans consentement fictif.
export const importPfePackRegistrations = asyncHandler(async (req, res) => {
  const program = req.body?.program;
  const contacts = normalizePfePackImportedContacts(req.body?.contacts, { program: program || undefined });
  const existing = await PfePackRegistration.find().select("email phone program").lean();
  const seenByProgram = new Map();
  const seenContactsFor = (contactProgram) => {
    if (!seenByProgram.has(contactProgram)) {
      seenByProgram.set(contactProgram, { emails: new Set(), phones: new Set() });
    }
    return seenByProgram.get(contactProgram);
  };
  for (const entry of existing) {
    const seen = seenContactsFor(normalizePfePackProgram(entry.program));
    const email = String(entry.email || "").trim().toLowerCase();
    const phone = normalizedImportPhone(entry.phone);
    if (email) seen.emails.add(email);
    if (phone) seen.phones.add(phone);
  }
  const unique = [];
  let duplicateCount = 0;

  for (const contact of contacts) {
    const seen = seenContactsFor(contact.program);
    const phoneKey = normalizedImportPhone(contact.phone);
    if ((contact.email && seen.emails.has(contact.email)) || (phoneKey && seen.phones.has(phoneKey))) {
      duplicateCount += 1;
      continue;
    }
    if (contact.email) seen.emails.add(contact.email);
    if (phoneKey) seen.phones.add(phoneKey);
    unique.push(contact);
  }

  const created = unique.length ? await PfePackRegistration.insertMany(unique) : [];
  res.status(201).json({
    importedCount: created.length,
    duplicateCount,
    registrations: created.map((registration) => serializePfePackRegistration(registration)),
  });
});

// POST /api/pfe-pack/registrations/manual : ajout admin avec les quatre
// coordonnées indispensables, sans déclarer un consentement étudiant.
export const createAdminPfePackRegistration = asyncHandler(async (req, res) => {
  const [contact] = normalizePfePackImportedContacts([req.body], {
    source: "admin-entry",
    program: req.body?.program || undefined,
    allowEmpty: true,
  });
  const email = contact.email.toLowerCase();
  const phone = normalizedImportPhone(contact.phone);
  const existing = await PfePackRegistration.find().select("email phone program").lean();
  const duplicate = existing.some((entry) => (
    normalizePfePackProgram(entry.program) === contact.program
    && ((email && String(entry.email || "").trim().toLowerCase() === email)
      || (phone && normalizedImportPhone(entry.phone) === phone))
  ));
  if (duplicate) fail("Un étudiant avec cette adresse e-mail ou ce téléphone existe déjà.", 409);

  const [registration] = await PfePackRegistration.create([contact]);
  res.status(201).json({ registration: serializePfePackRegistration(registration) });
});

// PATCH /api/pfe-pack/registrations/:id/contact : correction des contacts
// ajoutés par l'administration, sans modifier le statut ni le consentement.
export const updateAdminPfePackRegistration = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isRegistrationId(id)) fail("Identifiant de demande invalide.", 400);

  const current = await PfePackRegistration.findById(id).select("source program").lean();
  if (!current) fail("Demande introuvable.", 404);
  if (!["pdf-import", "admin-entry"].includes(current.source)) {
    fail("Seules les inscriptions ajoutées par l’administration peuvent être modifiées.", 403);
  }

  const [contact] = normalizePfePackImportedContacts([{
    fullName: req.body?.fullName,
    email: req.body?.email,
    phone: req.body?.phone,
    university: req.body?.university,
    city: req.body?.city,
  }], {
    source: "pdf-import",
    program: req.body?.program === undefined ? current.program || undefined : req.body.program,
    allowEmpty: true,
  });

  const existing = await PfePackRegistration.find().select("_id email phone program").lean();
  const duplicate = existing.some((entry) => (
    String(entry._id).toLowerCase() !== id.toLowerCase()
    && normalizePfePackProgram(entry.program) === contact.program
    && ((contact.email && String(entry.email || "").trim().toLowerCase() === contact.email)
      || (contact.phone && normalizedImportPhone(entry.phone) === normalizedImportPhone(contact.phone)))
  ));
  if (duplicate) fail("Un étudiant avec cette adresse e-mail ou ce téléphone existe déjà.", 409);

  const [firstName = "", ...lastNameParts] = contact.fullName.split(/\s+/);
  const registration = await PfePackRegistration.findByIdAndUpdate(
    id,
    {
      $set: {
        fullName: contact.fullName,
        firstName,
        lastName: lastNameParts.join(" "),
        email: contact.email,
        phone: contact.phone,
        university: contact.university,
        city: contact.city,
        program: contact.program,
      },
    },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!registration) fail("Demande introuvable.", 404);
  res.json({ registration: serializePfePackRegistration(registration) });
});

// GET /api/pfe-pack/registrations : toutes les demandes (Pack PFE et Summer
// Camp), les plus récentes d'abord. Le tableau de bord filtre par programme.
export const getPfePackRegistrations = asyncHandler(async (_req, res) => {
  const registrations = await PfePackRegistration.find()
    .sort({ createdAt: -1, _id: -1 })
    .select(LIST_FIELDS)
    .lean();
  res.json(registrations.map((registration) => serializePfePackRegistration(registration)));
});

// GET /api/pfe-pack/registrations/:id
export const getPfePackRegistrationById = asyncHandler(async (req, res) => {
  if (!isRegistrationId(req.params.id)) fail("Identifiant de demande invalide.", 400);
  const registration = await PfePackRegistration.findById(req.params.id)
    .populate("statusUpdatedBy", "name")
    .populate("callbackScheduledBy", "name")
    .lean();
  if (!registration) fail("Demande introuvable.", 404);
  res.json(serializePfePackRegistration(registration, { detail: true }));
});

// PATCH /api/pfe-pack/registrations/:id/status { status }
export const updatePfePackRegistrationStatus = asyncHandler(async (req, res) => {
  if (!isRegistrationId(req.params.id)) fail("Identifiant de demande invalide.", 400);
  const status = req.body?.status;
  if (!PFE_PACK_STATUSES.has(status) || status === "callback") fail("Statut invalide.", 400);
  const rawContactNote = req.body?.contactNote;
  if (status === "contacted" && rawContactNote !== undefined
    && (typeof rawContactNote !== "string" || rawContactNote.length > 500)) {
    fail("La note de contact est invalide.", 400);
  }

  const updates = { status, statusUpdatedAt: new Date(), statusUpdatedBy: req.user._id };
  if (status === "contacted") updates.contactNote = (rawContactNote || "").trim();
  const registration = await PfePackRegistration.findByIdAndUpdate(
    req.params.id,
    {
      $set: updates,
      $unset: {
        callbackAt: 1,
        callbackNote: 1,
        callbackScheduledBy: 1,
        callbackSentAt: 1,
        callbackNextAttemptAt: 1,
        callbackAttempts: 1,
        callbackClaimedAt: 1,
      },
    },
    { returnDocument: "after", runValidators: true },
  ).populate("statusUpdatedBy", "name").lean();
  if (!registration) fail("Demande introuvable.", 404);
  res.json({ registration: serializePfePackRegistration(registration, { detail: true }) });
});

// Planifie ou reprogramme un rappel demandé par l'administrateur.
export const schedulePfePackCallback = asyncHandler(async (req, res) => {
  if (!isRegistrationId(req.params.id)) fail("Identifiant de demande invalide.", 400);

  const callbackAt = new Date(req.body?.callbackAt);
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
  const now = new Date();
  const latestCallbackAt = new Date(now.getTime() + 48 * 60 * 60_000);
  if (
    Number.isNaN(callbackAt.getTime())
    || callbackAt <= now
    || callbackAt > latestCallbackAt
  ) {
    fail("Choisissez une date et une heure dans les prochaines 48 heures.", 400);
  }
  if (!note || note.length > 500) fail("La note du rappel est obligatoire (500 caractères maximum).", 400);

  const registration = await PfePackRegistration.findByIdAndUpdate(
    req.params.id,
    {
      $set: {
        status: "callback",
        statusUpdatedAt: now,
        statusUpdatedBy: req.user._id,
        callbackAt,
        callbackNote: note,
        callbackScheduledBy: req.user._id,
        callbackSentAt: null,
        callbackNextAttemptAt: null,
        callbackAttempts: 0,
        callbackClaimedAt: null,
      },
    },
    { returnDocument: "after", runValidators: true },
  ).populate("statusUpdatedBy", "name").populate("callbackScheduledBy", "name").lean();
  if (!registration) fail("Demande introuvable.", 404);
  res.json({ registration: serializePfePackRegistration(registration, { detail: true }) });
});
