import { escapeRegex } from "./escapeRegex.js";

/* Lecture sécurisée des paramètres de GET /api/offers (liste publique).
   req.query n'est PAS nettoyé par mongoSanitize : un paramètre répété
   (?search=a&search=b) arrive en tableau, d'où la conversion stricte en texte.
   Fonctions PURES, testées dans tests/offerQuery.test.js. */

export const OFFER_SEARCH_MAX_LENGTH = 100;
export const DEFAULT_OFFER_SORT = "-createdAt -_id";
export const DEFAULT_OFFER_PAGE_SIZE = 9;
export const MAX_OFFER_PAGE_SIZE = 50;

// Valeurs envoyées par le front (OffersPage.jsx, offers/OffersList.jsx :
// recent / oldest / relevance) + l'ancienne valeur par défaut de l'API.
// _id départage les dates égales : pagination stable d'une page à l'autre.
// « Pertinence » = offres les plus consultées d'abord (compteur views réel).
export const OFFER_SORTS = Object.freeze({
  recent: DEFAULT_OFFER_SORT,
  "-createdAt": DEFAULT_OFFER_SORT,
  oldest: "createdAt _id",
  createdAt: "createdAt _id",
  relevance: "-views -createdAt -_id",
});

// Offres visibles publiquement (liste /offers et sitemap.xml) : actives, ou
// anciennes offres sans champ isActive. Nouvel objet à chaque appel (getOffers
// le modifie).
export function publicOfferFilter() {
  return { $or: [{ isActive: true }, { isActive: { $exists: false } }] };
}

// Texte de recherche : chaîne uniquement (tableau/objet ignorés), 100 caractères max.
export function offerSearchText(value) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, OFFER_SEARCH_MAX_LENGTH).trimEnd();
}

// Condition $regex insensible à la casse, texte échappé (recherche littérale).
export function offerSearchRegex(value) {
  const text = offerSearchText(value);
  return text ? { $regex: escapeRegex(text), $options: "i" } : null;
}

// Court terme (BI, AI, UI…) : recherche uniquement dans le domaine pour
// éviter que les lettres soient trouvées par hasard dans une description.
export function offerSearchFields(search, regex) {
  if (offerSearchText(search).length <= 2) return [{ domain: regex }];
  return [
    { title: regex },
    { description: regex },
    { companyName: regex },
    { domain: regex },
    { skills: regex },
  ];
}

// Tri en liste blanche : toute autre valeur retombe sur « plus récent ».
export function resolveOfferSort(value) {
  return typeof value === "string" && Object.hasOwn(OFFER_SORTS, value)
    ? OFFER_SORTS[value]
    : DEFAULT_OFFER_SORT;
}

function positiveInt(value, fallback) {
  const number = typeof value === "string" || typeof value === "number" ? Number.parseInt(value, 10) : NaN;
  return Number.isFinite(number) && number >= 1 ? number : fallback;
}

// Page et taille de page : valeur invalide → valeur par défaut (au lieu de NaN,
// qui faisait échouer skip/limit), taille plafonnée à 50.
// Au-delà, la liste est forcément vide ; borne aussi le skip envoyé à MongoDB
// (un numéro énorme dépasserait l'entier 64 bits et provoquerait une 500).
export const MAX_OFFER_PAGE = 10000;

export function parseOfferPagination({ page, limit } = {}) {
  const pageNum = Math.min(MAX_OFFER_PAGE, positiveInt(page, 1));
  const limitNum = Math.min(MAX_OFFER_PAGE_SIZE, positiveInt(limit, DEFAULT_OFFER_PAGE_SIZE));
  return { pageNum, limitNum, skip: (pageNum - 1) * limitNum };
}
