// Programmes servis par le même formulaire public et la même collection :
// Pack PFE (/pack-pfe) et Summer Camp (/summer-camp). Mêmes valeurs côté
// frontend : src/utils/pfePackAdmin.js.
export const PFE_PACK_PROGRAMS = ["pfe-pack", "summer-camp"];
export const DEFAULT_PFE_PACK_PROGRAM = "pfe-pack";

// Une demande enregistrée avant l'ajout du programme n'en a pas : « pfe-pack ».
export const normalizePfePackProgram = (program) => (PFE_PACK_PROGRAMS.includes(program) ? program : DEFAULT_PFE_PACK_PROGRAM);

function invalid(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

function optionalText(value, field, maxLength) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.trim().length > maxLength) {
    invalid(`Le champ ${field} ne doit pas dépasser ${maxLength} caractères.`);
  }
  return value.trim();
}

function validateAppointment(appointmentAt, appointmentTimeZone) {
  if (appointmentAt === undefined && appointmentTimeZone === undefined) return {};
  if (typeof appointmentAt !== "string" || typeof appointmentTimeZone !== "string" || appointmentTimeZone.length > 100) {
    invalid("Choisissez une date, une heure et un fuseau horaire valides.");
  }

  const date = new Date(appointmentAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== appointmentAt || date.getTime() <= Date.now()) {
    invalid("Le rendez-vous proposé doit être une date future valide.");
  }

  try {
    new Intl.DateTimeFormat("en", { timeZone: appointmentTimeZone });
  } catch {
    invalid("Le fuseau horaire du rendez-vous est invalide.");
  }

  return { appointmentAt: date, appointmentTimeZone };
}

export function validatePfePackRegistration(input) {
  const {
    fullName, firstName, lastName, phone, email, university, city, technologies, locationMode, preferredLocation,
    subject, consentConfirmed, appointmentAt, appointmentTimeZone, program,
  } = input || {};

  const cleanedFirstName = optionalText(firstName, "firstName", 80);
  const cleanedLastName = optionalText(lastName, "lastName", 80);
  const suppliedName = optionalText(fullName, "fullName", 161);
  const cleanedFullName = fullName === undefined
    ? [cleanedFirstName, cleanedLastName].filter(Boolean).join(" ")
    : suppliedName;
  if (!cleanedFullName) invalid("Le nom complet est requis.");

  const cleanedPhone = optionalText(phone, "phone", 32);
  if (!cleanedPhone) invalid("Le numéro de téléphone est requis.");

  const cleanedEmail = optionalText(email, "email", 254);
  if (cleanedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
    invalid("Veuillez saisir une adresse email valide.");
  }

  const cleanedUniversity = optionalText(university, "university", 160);
  const cleanedCity = optionalText(city, "city", 100);

  if (technologies !== undefined && technologies !== null && !Array.isArray(technologies)) {
    invalid("La liste des technologies est invalide.");
  }
  const submittedTechnologies = Array.isArray(technologies) ? technologies : [];
  if (submittedTechnologies.length > 20) invalid("Indiquez au maximum 20 technologies.");
  const cleanedTechnologies = [...new Set(submittedTechnologies.map((technology) => {
    if (typeof technology !== "string" || technology.trim().length > 160) {
      invalid("Chaque technologie doit contenir au maximum 160 caractères.");
    }
    return technology.trim();
  }).filter(Boolean))];

  const cleanedLocationMode = locationMode === undefined || locationMode === null ? "" : locationMode;
  if (!["", "remote", "onsite"].includes(cleanedLocationMode)) invalid("Choisissez un mode de stage valide.");
  const cleanedLocation = optionalText(preferredLocation, "preferredLocation", 200);

  if (consentConfirmed !== undefined && typeof consentConfirmed !== "boolean") {
    invalid("La confirmation doit être un booléen.");
  }
  if (consentConfirmed !== true) invalid("Confirmez votre accord avant l’envoi.");
  if (subject !== undefined && subject !== null && (typeof subject !== "string" || subject.trim().length > 3000)) {
    invalid("Le sujet ne doit pas dépasser 3000 caractères.");
  }

  // Programme facultatif : absent (ou vide) → Pack PFE ; toute autre valeur,
  // y compris un type autre qu'une chaîne (null, tableau, objet…), est refusée.
  const cleanedProgram = typeof program === "string" ? program.trim() : program;
  if (cleanedProgram !== undefined && cleanedProgram !== "" && !PFE_PACK_PROGRAMS.includes(cleanedProgram)) {
    invalid("Programme invalide.");
  }

  return {
    fullName: cleanedFullName,
    firstName: cleanedFirstName,
    lastName: cleanedLastName,
    phone: cleanedPhone,
    email: cleanedEmail.toLowerCase(),
    university: cleanedUniversity,
    city: cleanedCity,
    technologies: cleanedTechnologies,
    locationMode: cleanedLocationMode,
    preferredLocation: cleanedLocationMode === "onsite" ? cleanedLocation : "",
    consentConfirmed: consentConfirmed === true,
    program: cleanedProgram || DEFAULT_PFE_PACK_PROGRAM,
    ...validateAppointment(appointmentAt, appointmentTimeZone),
    ...(typeof subject === "string" ? { subject: subject.trim() } : {}),
  };
}
