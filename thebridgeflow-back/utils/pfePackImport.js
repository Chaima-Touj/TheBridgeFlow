import { DEFAULT_PFE_PACK_PROGRAM, PFE_PACK_PROGRAMS } from "./validatePfePackRegistration.js";

const MAX_CONTACTS = 500;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

function readText(value, field, maxLength) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") fail(`Le champ ${field} est invalide.`);
  const text = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (text.length > maxLength) fail(`Le champ ${field} dépasse la longueur autorisée.`);
  return text;
}

export function normalizePfePackImportedContacts(contacts, {
  source = "pdf-import",
  program = DEFAULT_PFE_PACK_PROGRAM,
  allowEmpty = false,
} = {}) {
  if (!["pdf-import", "admin-entry"].includes(source)) fail("La source de l’inscription est invalide.");
  if (!PFE_PACK_PROGRAMS.includes(program)) fail("Programme invalide.");
  if (!Array.isArray(contacts) || contacts.length === 0 || contacts.length > MAX_CONTACTS) {
    fail(`Importez entre 1 et ${MAX_CONTACTS} contacts à la fois.`);
  }

  return contacts.map((contact) => {
    if (!contact || typeof contact !== "object" || Array.isArray(contact)) fail("Un contact importé est invalide.");
    const contactProgram = contact.program === undefined ? program : contact.program;
    if (!PFE_PACK_PROGRAMS.includes(contactProgram)) fail("Programme invalide.");
    const firstName = readText(contact.firstName, "prénom", 80);
    const lastName = readText(contact.lastName, "nom", 80);
    const fullName = source === "admin-entry"
      ? [firstName, lastName].filter(Boolean).join(" ")
      : readText(contact.fullName, "nom", 161);
    const email = readText(contact.email, "e-mail", 254).toLowerCase();
    const phone = readText(contact.phone, "téléphone", 32);
    const university = readText(contact.university, "établissement", 160);
    const city = readText(contact.city, "ville", 100);

    if (email && !EMAIL_PATTERN.test(email)) fail("Une adresse e-mail importée est invalide.");
    if (phone) {
      const digits = phone.replace(/\D/g, "");
      if (digits.length < 6 || digits.length > 15) fail("Un numéro de téléphone importé est invalide.");
    }
    if (!allowEmpty && !fullName && !email && !phone) fail("Chaque contact doit avoir un nom, un e-mail ou un téléphone.");
    if (!allowEmpty && source === "admin-entry" && (!firstName || !lastName || !email || !phone || !university)) {
      fail("Le prénom, le nom, l’adresse e-mail, le téléphone et l’université sont obligatoires.");
    }

    return {
      fullName,
      firstName,
      lastName,
      email,
      phone,
      university,
      city,
      program: contactProgram,
      source,
      consentConfirmed: false,
    };
  });
}
