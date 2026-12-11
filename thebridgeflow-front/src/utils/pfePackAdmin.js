/* Tableau de bord admin → Pack PFE & Summer Camp : fonctions pures (comptage
   par programme et par statut, filtres et recherche côté client, regroupement
   des technologies). */

import { normalizeRequestStatus } from "./requestStatuses.js";

/* Programmes servis par le même formulaire et la même collection. Mêmes
   valeurs que le backend (thebridgeflow-back/utils/validatePfePackRegistration.js)
   et que les pages publiques (constants/programPages.js). */
export const PROGRAMS = ["pfe-pack", "summer-camp"];
export const DEFAULT_PROGRAM = "pfe-pack";

// Une demande enregistrée avant l'ajout du programme n'en a pas : « pfe-pack ».
export const programOf = (registration) => (PROGRAMS.includes(registration?.program) ? registration.program : DEFAULT_PROGRAM);

// Filtre par programme (?program= dans l'URL) : "all" | "pfe-pack" | "summer-camp" ; toute autre valeur → "all".
export const normalizeProgramFilter = (value) => (PROGRAMS.includes(value) ? value : "all");

const inProgram = (registration, program) => !program || program === "all" || programOf(registration) === program;

// Une demande enregistrée avant l'ajout du suivi n'a pas de statut : « new ».
export const registrationStatus = (registration) => (
  registration?.status === "callback" ? "callback" : normalizeRequestStatus(registration?.status)
);

export function registrationName(registration) {
  const fullName = String(registration?.fullName ?? "").trim();
  return fullName || [registration?.firstName, registration?.lastName].filter(Boolean).join(" ").trim();
}

export function countByProgram(list = []) {
  const counts = { all: 0, "pfe-pack": 0, "summer-camp": 0 };
  for (const registration of list) {
    counts.all += 1;
    counts[programOf(registration)] += 1;
  }
  return counts;
}

// Nombre de demandes de chaque statut, à l'intérieur du programme choisi ("all" : tous).
export function countByStatus(list = [], { program = "all" } = {}) {
  const counts = { all: 0, new: 0, contacted: 0, confirmed: 0, callback: 0 };
  for (const registration of list) {
    if (!inProgram(registration, program)) continue;
    counts.all += 1;
    counts[registrationStatus(registration)] += 1;
  }
  return counts;
}

// Minuscules, sans accents ni espaces superflus : « Université » = « universite ».
export function normalizeSearchText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const digitsOf = (value) => String(value ?? "").replace(/\D/g, "");

/* Numéro saisi sans espaces ou avec l'indicatif (29324873, +216 29324873,
   0021629324873) : comparé aux seuls chiffres du téléphone enregistré
   (« +216 29 324 873 »). Renvoie les variantes à chercher (vide = pas un numéro). */
function phoneQueries(search) {
  if (!/^[\d\s().+-]+$/.test(search)) return [];
  let digits = digitsOf(search);
  if (digits.length < 3) return [];
  const variants = [digits];
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
    variants.push(digits);
  }
  if (digits.length > 8 && digits.startsWith("216")) variants.push(digits.slice(3));
  return variants;
}

const searchableText = (registration) => normalizeSearchText([
  registration.fullName,
  registration.firstName,
  registration.lastName,
  registration.email,
  registration.phone,
  registration.university,
  registration.city,
  ...(Array.isArray(registration.technologies) ? registration.technologies : []),
].join(" "));

/* program : "all" (ou vide) | "pfe-pack" | "summer-camp".
   status : "all" (ou vide) | "new" | "contacted" | "confirmed".
   search : chaque mot doit apparaître dans au moins un champ (nom et prénom
   dans n'importe quel ordre, e-mail, téléphone, établissement, ville,
   technologies), sans tenir compte de la casse ni des accents. */
export function filterRegistrations(list = [], { program = "all", status = "all", search = "" } = {}) {
  const rawSearch = String(search ?? "").trim();
  const query = normalizeSearchText(rawSearch);
  const tokens = query ? query.split(" ") : [];
  const phones = phoneQueries(rawSearch);

  return list.filter((registration) => {
    if (!inProgram(registration, program)) return false;
    if (status && status !== "all" && registrationStatus(registration) !== status) return false;
    if (!tokens.length) return true;
    const text = searchableText(registration);
    if (tokens.every((token) => text.includes(token))) return true;
    const phoneDigits = digitsOf(registration.phone);
    return phoneDigits.length > 0 && phones.some((digits) => phoneDigits.includes(digits));
  });
}

// Parenthèses équilibrées (« a (b) » oui, « a) (b » non).
function isBalanced(text) {
  let depth = 0;
  for (const char of text) {
    if (char === "(") depth += 1;
    else if (char === ")" && --depth < 0) return false;
  }
  return depth === 0;
}

// « Business Intelligence (BI) » → { name: "Business Intelligence", detail: "BI" }.
export function splitTechnology(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  const match = /^([^()]+?) ?\((.*)\)$/.exec(text);
  if (!match || !isBalanced(match[2])) return { name: text, detail: "" };
  return { name: match[1].trim(), detail: match[2].trim() };
}

/* Regroupe les technologies qui ont le même nom principal, dans l'ordre de
   saisie : « Artificial Intelligence (AI Chatbot / Système de recommandation) »
   et « Artificial Intelligence (IA Chatbot) » → un groupe « Artificial
   Intelligence » avec deux précisions. « DevOps » → groupe sans précision. */
export function groupTechnologies(list = []) {
  const groups = [];
  const byName = new Map();
  for (const value of Array.isArray(list) ? list : []) {
    const { name, detail } = splitTechnology(value);
    if (!name) continue;
    const key = normalizeSearchText(name);
    let group = byName.get(key);
    if (!group) {
      group = { name, details: [] };
      byName.set(key, group);
      groups.push(group);
    }
    const detailKey = normalizeSearchText(detail);
    if (detailKey && !group.details.some((existing) => normalizeSearchText(existing) === detailKey)) {
      group.details.push(detail);
    }
  }
  return groups;
}

/* Après un changement de statut : met à jour la ligne de la liste (statut,
   date et auteur du changement) sans recharger la page. */
export function applyStatusUpdate(list = [], updated) {
  if (!updated?._id) return list;
  return list.map((registration) => (registration._id === updated._id
    ? {
      ...registration,
      status: registrationStatus(updated),
      statusUpdatedAt: updated.statusUpdatedAt ?? null,
      statusUpdatedBy: updated.statusUpdatedBy ?? null,
      contactNote: updated.contactNote ?? registration.contactNote ?? "",
      callbackAt: updated.callbackAt ?? null,
      callbackNote: updated.callbackNote ?? "",
      callbackScheduledBy: updated.callbackScheduledBy ?? null,
    }
    : registration));
}

export function initials(firstName = "", lastName = "") {
  const first = String(firstName ?? "").trim();
  const last = String(lastName ?? "").trim();
  const words = first.split(/\s+/).filter(Boolean);
  return `${words[0]?.charAt(0) || ""}${last.charAt(0) || (words.length > 1 ? words[words.length - 1].charAt(0) : "")}`.toUpperCase();
}

// Adresse encodée : aucun paramètre (?cc=, &body=…) ne peut être injecté dans le lien.
export const mailtoHref = (email) => `mailto:${encodeURIComponent(String(email ?? "").trim()).replace(/%40/g, "@")}`;

// « +216 29 324 873 » → « tel:+21629324873 ».
export const telHref = (phone) => `tel:${String(phone ?? "").replace(/[^\d+]/g, "")}`;
