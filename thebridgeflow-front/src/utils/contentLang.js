// Contenus saisis en français dans la base (formations, offres, événements,
// actualités) : quand l'interface est en anglais ou en arabe, on donne leur
// vraie langue aux lecteurs d'écran et aux moteurs (WCAG 3.1.2), avec un sens
// de lecture gauche → droite. En français, rien n'est ajouté.
export function contentLangProps(uiLang) {
  return uiLang && !String(uiLang).toLowerCase().startsWith("fr") ? { lang: "fr", dir: "ltr" } : {};
}

// Offres (localizeOffer) : un champ traduit dans la langue de l'interface
// n'a besoin de rien. Sinon le texte brut est affiché en repli : on indique
// sa langue seulement s'il est identique à la version française (ou anglaise).
export function offerFieldLangProps(offer, field, uiLang) {
  const ui = String(uiLang || "fr").toLowerCase().split("-")[0];
  const value = offer?.[field];
  if (typeof value !== "string" || !value) return {};
  const translations = offer.translations || {};
  if (translations[ui]?.[field] === value) return {};
  if (ui !== "fr" && translations.fr?.[field] === value) return contentLangProps(ui);
  if (ui !== "en" && translations.en?.[field] === value) return { lang: "en", dir: "ltr" };
  return {};
}
