import { EMAIL_PATTERN } from "./validateEventParticipationRequest.js";

const EVENT_CITIES = ["Tunis", "Sousse"];

function invalid(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

function requiredText(value, label, maxLength) {
  if (typeof value !== "string" || !value.trim()) invalid(`${label} est requis.`);
  if (value.trim().length > maxLength) invalid(`${label} ne doit pas dépasser ${maxLength} caractères.`);
  return value.trim().replace(/\s+/g, " ");
}

export function validateEventRegistrationRequest(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    invalid("Données du formulaire invalides.");
  }

  const fullName = requiredText(input.fullName, "Le nom complet", 241);
  const [firstName, ...lastNameParts] = fullName.split(" ");
  const lastName = lastNameParts.join(" ");
  if (!lastName) invalid("Veuillez saisir le prénom et le nom.");
  if (firstName.length > 120 || lastName.length > 120) {
    invalid("Le nom complet ne doit pas dépasser 120 caractères par partie.");
  }

  const email = requiredText(input.email, "L'adresse e-mail", 254).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) invalid("Veuillez saisir une adresse e-mail valide.");

  const phone = requiredText(input.phone, "Le numéro de téléphone", 32);
  if (!/^[+\d().\s-]+$/.test(phone) || (phone.match(/\d/g) || []).length < 6) {
    invalid("Veuillez saisir un numéro de téléphone valide.");
  }

  if (typeof input.eventCity !== "string" || !EVENT_CITIES.includes(input.eventCity.trim())) {
    invalid("Choisissez Tunis ou Sousse.");
  }

  if (input.university !== undefined && input.university !== null && typeof input.university !== "string") {
    invalid("L'université doit être du texte.");
  }
  const university = typeof input.university === "string" && input.university.trim()
    ? requiredText(input.university, "L'université", 160)
    : "";

  return { fullName, firstName, lastName, email, phone, eventCity: input.eventCity.trim(), university };
}
