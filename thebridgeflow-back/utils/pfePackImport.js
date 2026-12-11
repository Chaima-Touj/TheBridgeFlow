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

export function normalizePfePackImportedContacts(contacts) {
  if (!Array.isArray(contacts) || contacts.length === 0 || contacts.length > MAX_CONTACTS) {
    fail(`Importez entre 1 et ${MAX_CONTACTS} contacts à la fois.`);
  }

  return contacts.map((contact) => {
    if (!contact || typeof contact !== "object" || Array.isArray(contact)) fail("Un contact importé est invalide.");
    const fullName = readText(contact.fullName, "nom", 161);
    const email = readText(contact.email, "e-mail", 254).toLowerCase();
    const phone = readText(contact.phone, "téléphone", 32);
    const university = readText(contact.university, "établissement", 160);

    if (email && !EMAIL_PATTERN.test(email)) fail("Une adresse e-mail importée est invalide.");
    if (phone) {
      const digits = phone.replace(/\D/g, "");
      if (digits.length < 6 || digits.length > 15) fail("Un numéro de téléphone importé est invalide.");
    }
    if (!fullName && !email && !phone) fail("Chaque contact doit avoir un nom, un e-mail ou un téléphone.");

    return {
      fullName,
      email,
      phone,
      university,
      program: "pfe-pack",
      source: "pdf-import",
      consentConfirmed: false,
    };
  });
}
