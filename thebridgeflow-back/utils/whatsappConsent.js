export function buildWhatsAppConsentUpdate({
  optIn,
  wasOptedIn = false,
  optedInAt = null,
  optedOutAt = null,
  now = new Date(),
}) {
  if (typeof optIn !== "boolean") throw new TypeError("WhatsApp consent must be a boolean.");

  if (optIn) {
    return {
      whatsappOptIn: true,
      whatsappOptInAt: wasOptedIn && !optedOutAt ? optedInAt || now : now,
      whatsappOptOutAt: null,
    };
  }

  return {
    whatsappOptIn: false,
    whatsappOptInAt: optedInAt,
    whatsappOptOutAt: wasOptedIn ? now : optedOutAt,
    // Une désinscription depuis le compte clôt aussi une demande d'arrêt en attente.
    ...PENDING_OPT_OUT_RESET,
  };
}

/* ── Consentement WhatsApp : état et historique ──────────────────────────── */

// Champs d'une demande d'arrêt WhatsApp en attente de confirmation.
export const PENDING_OPT_OUT_RESET = Object.freeze({
  whatsappOptOutPendingAt: null,
  whatsappOptOutPendingSource: "",
  whatsappOptOutPendingWamid: "",
});

export const WHATSAPP_CONSENT_ACTIONS = [
  "opt_in",            // inscription / paramètres du compte
  "opt_out_requested", // STOP reçu : confirmation demandée
  "opt_out",           // désinscription effective
  "opt_out_cancelled", // « Non, continuer »
  "resubscribed",      // réabonnement par un administrateur
];

export const WHATSAPP_CONSENT_SOURCES = [
  "whatsapp_button",      // bouton « Arreter les messages » du template
  "whatsapp_text",        // STOP / ARRET écrit
  "whatsapp_yes",         // « Oui, arrêter »
  "whatsapp_no",          // « Non, continuer »
  "timeout",              // pas de réponse sous 24 h
  "confirmation_failed",  // le message de confirmation n'a pas pu partir
  "account_settings",     // paramètres du compte
  "registration",         // case cochée à l'inscription
  "admin",                // administrateur
];

/** "pending" (demande d'arrêt à confirmer), "subscribed" ou "unsubscribed". */
export function whatsappConsentStatus(user) {
  if (!user) return "unsubscribed";
  if (user.whatsappOptOutPendingAt) return "pending";
  return user.whatsappOptIn === true ? "subscribed" : "unsubscribed";
}
