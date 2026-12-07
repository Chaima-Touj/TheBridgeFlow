// Types d'offre : valeurs stockées en base (inchangées) → clé i18n du libellé
// affiché. Mêmes clés que le formulaire admin des offres (AdminOffers).
export const OFFER_TYPE_LABEL_KEYS = {
  stage: "adminOffers.typeStage",
  PFE: "adminOffers.typePFE",
  alternance: "adminOffers.typeAlternance",
  formation: "adminOffers.typeFormation",
  "vidéo": "adminOffers.typeVideo",
};

// Libellé traduit d'un type d'offre ; une valeur inconnue est affichée telle quelle.
export function offerTypeLabel(type, t) {
  if (!type) return "";
  const key = OFFER_TYPE_LABEL_KEYS[type] || OFFER_TYPE_LABEL_KEYS[String(type).toLowerCase()];
  return key ? t(key) : type;
}
