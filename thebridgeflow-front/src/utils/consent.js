// Choix de l'utilisateur sur les cookies de mesure d'audience (bannière).
// « accepted » : Google Analytics peut se charger ; « refused » ou aucun
// choix : rien n'est chargé. La clé localStorage est celle déjà utilisée par
// la bannière, pour respecter les choix enregistrés avant ce module.
const CONSENT_KEY = "cookie_consent";
const CONSENT_EVENT = "cookie-consent";
const VALUES = ["accepted", "refused"];

// Renvoie "accepted", "refused", ou null si aucun choix valable n'existe.
export function getConsent() {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return VALUES.includes(value) ? value : null;
  } catch {
    return null;
  }
}

// Enregistre le choix et prévient le reste de l'application (même onglet).
export function setConsent(value) {
  if (!VALUES.includes(value)) return;
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // stockage indisponible : le choix vaut pour cette visite seulement
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: value }));
}

// Abonnement aux changements de choix ; renvoie la fonction de désabonnement.
export function onConsentChange(callback) {
  const handler = (event) => callback(event.detail);
  window.addEventListener(CONSENT_EVENT, handler);
  return () => window.removeEventListener(CONSENT_EVENT, handler);
}
