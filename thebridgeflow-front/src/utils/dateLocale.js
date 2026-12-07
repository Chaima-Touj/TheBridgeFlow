// Dates et heures affichées dans la langue de l'interface (i18n.language).
// Même convention que le reste du site : fr-FR / en-GB / ar-TN, chiffres
// latins (numberingSystem "latn") et heures sur 24 h (hourCycle "h23").
const LOCALES = { fr: "fr-FR", en: "en-GB", ar: "ar-TN" };

// "en-US", "ar", undefined… → code court pris en charge (repli : fr).
export function baseLanguage(language) {
  const base = String(language || "fr").toLowerCase().split("-")[0];
  return LOCALES[base] ? base : "fr";
}

export const intlLocale = (language) => LOCALES[baseLanguage(language)];

const toDate = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Date seule ; "" si la valeur est absente ou invalide.
export function formatLocalDate(value, language, options = {}) {
  const date = toDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat(intlLocale(language), { numberingSystem: "latn", ...options }).format(date);
}

// Heure (ou date + heure avec dateStyle/timeStyle) ; "" si absente ou invalide.
export function formatLocalTime(value, language, options = { hour: "2-digit", minute: "2-digit" }) {
  const date = toDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat(intlLocale(language), { numberingSystem: "latn", hourCycle: "h23", ...options }).format(date);
}
