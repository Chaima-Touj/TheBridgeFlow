/* ── Erreurs de l'API WhatsApp Cloud ─────────────────────────────────────────
   Graph renvoie { error: { message, type, code, error_subcode, error_data,
   fbtrace_id } }, le plus souvent avec un statut HTTP 400 — y compris pour
   les erreurs temporaires (débit) : le statut HTTP seul ne suffit donc pas à
   décider d'un nouvel essai. Cinq issues :
   - "pause"    : touche tous les envois (token, permissions, numéro, template,
                  paiement…) : la file est suspendue jusqu'à reprise par un
                  administrateur, aucun message n'échoue ;
   - "throttle" : limite de débit du compte ou de l'application : toute la file
                  attend (délai croissant), le message ne perd pas d'essai ;
   - "retry"    : temporaire (panne Meta, réseau, limite par destinataire) :
                  nouvel essai de ce message avec backoff ;
   - "terminal" : propre à ce destinataire / ce message, inutile de réessayer ;
   - "uncertain": pas de réponse claire après l'envoi (délai dépassé, connexion
                  coupée pendant l'appel, passerelle 502/504) : le message a
                  peut-être été reçu, il échoue sans être renvoyé (ni
                  automatiquement ni par « Relancer ») et la file ralentit.
   Références : https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes */

const PAUSE_CODES = new Set([
  3,       // API Method / capability manquante
  10,      // Permission denied
  190,     // Access token expiré ou invalide
  200,     // Permission error
  368,     // Compte temporairement bloqué (politique)
  130497,  // Compte non autorisé à écrire dans ce pays
  131005,  // Access denied (permission retirée)
  131008,  // Paramètre obligatoire manquant (payload du template)
  131031,  // Compte verrouillé
  131037,  // Nom d'affichage du numéro pas encore approuvé
  131042,  // Problème d'éligibilité / moyen de paiement
  131045,  // Numéro non enregistré (certificat)
  132000,  // Nombre de paramètres du template incorrect
  132001,  // Template introuvable (nom / langue)
  132015,  // Template mis en pause (qualité)
  132016,  // Template désactivé
  133010,  // Numéro d'entreprise non enregistré
]);

// Code 100 (paramètre invalide) + sous-code 33 : l'identifiant du numéro
// (WA_PHONE_NUMBER_ID) n'existe pas ou n'est pas accessible avec ce token.
const PAUSE_CODE_SUBCODES = new Map([[100, new Set([33])]]);

const THROTTLE_CODES = new Set([
  4,       // API Too Many Calls (débit de l'application)
  80007,   // Rate limit du compte WhatsApp Business
  130429,  // Rate limit hit (débit du numéro)
  131048,  // Spam rate limit hit
  131057,  // Compte en maintenance (temporaire)
]);

const RETRYABLE_CODES = new Set([
  1,       // API Unknown
  2,       // API Service (temporaire)
  131000,  // Something went wrong
  131016,  // Service unavailable
  131056,  // Pair rate limit hit (trop de messages au même destinataire)
  133004,  // Server temporarily unavailable
]);

// Erreurs de service (pas de destinataire en cause) : on ralentit aussi toute
// la file pour ne pas épuiser les essais de chaque message pendant une panne.
const SERVICE_WIDE_RETRY_CODES = new Set([1, 2, 131000, 131016, 133004]);

// REQUEST_INVALID : requête impossible à construire (token avec un caractère
// invisible, CLIENT_URL sans schéma…) : rien n'est parti, configuration à corriger.
const LOCAL_PAUSE_CODES = new Set(["WHATSAPP_SENDING_DISABLED", "WHATSAPP_NOT_CONFIGURED", "REQUEST_INVALID"]);

// Connexion jamais établie (DNS, refus, TLS) : la demande n'est pas partie,
// un nouvel essai automatique est sans risque de doublon.
const CONNECTION_NOT_ESTABLISHED_CODES = [
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "ERR_TLS_CERT_ALTNAME_INVALID",
];

function toNumber(value) {
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

/**
 * Extrait les informations utiles d'une réponse d'erreur Graph (jamais le
 * token : il ne figure pas dans la réponse).
 */
export function parseWhatsAppApiError(body, httpStatus) {
  const error = body && typeof body === "object" ? body.error || {} : {};
  return {
    httpStatus: toNumber(httpStatus),
    code: toNumber(error.code),
    subcode: toNumber(error.error_subcode),
    type: typeof error.type === "string" ? error.type : "",
    message: typeof error.message === "string" ? error.message.slice(0, 1000) : "",
    details: typeof error.error_data?.details === "string" ? error.error_data.details.slice(0, 1000) : "",
    fbtraceId: typeof error.fbtrace_id === "string" ? error.fbtrace_id : "",
  };
}

/**
 * @param {{ code?: number|null, subcode?: number|null, httpStatus?: number|null, localCode?: string }} error
 * @returns {"pause" | "throttle" | "retry" | "terminal" | "uncertain"}
 */
export function classifyWhatsAppError({ code = null, subcode = null, httpStatus = null, localCode = "" } = {}) {
  if (LOCAL_PAUSE_CODES.has(localCode)) return "pause";
  if (code !== null && PAUSE_CODES.has(code)) return "pause";
  if (code !== null && subcode !== null && PAUSE_CODE_SUBCODES.get(code)?.has(subcode)) return "pause";
  if (code !== null && THROTTLE_CODES.has(code)) return "throttle";
  if (code !== null && RETRYABLE_CODES.has(code)) return "retry";
  // Limite de débit HTTP, quel que soit le code Graph : toute la file attend.
  if (httpStatus === 429) return "throttle";
  if (httpStatus === null) {
    // Connexion jamais établie : rien n'est parti. Sinon (délai dépassé,
    // connexion coupée, erreur inconnue) le message a peut-être été reçu.
    return CONNECTION_NOT_ESTABLISHED_CODES.includes(localCode) ? "retry" : "uncertain";
  }
  // Passerelle sans réponse de Graph : la demande a peut-être abouti derrière.
  if ((httpStatus === 502 || httpStatus === 504) && code === null) return "uncertain";
  if (httpStatus >= 500) return "retry";
  return "terminal";
}

/**
 * Vrai si un nouvel essai doit aussi ralentir toute la file (panne côté Meta /
 * réseau) : toute erreur 5xx ou sans réponse, quel que soit le code Graph.
 */
export function isServiceWideWhatsAppError({ code = null, httpStatus = null } = {}) {
  if (httpStatus === null || httpStatus >= 500) return true;
  return code !== null && SERVICE_WIDE_RETRY_CODES.has(code);
}

// Échecs où la demande n'a certainement pas été acceptée par Meta : Graph a
// répondu par une erreur (code numérique ou HTTP_xxx), l'envoi était coupé,
// ou la connexion n'a jamais été établie. Les autres (délai dépassé,
// connexion coupée pendant l'appel, envoi interrompu, réponse sans
// identifiant…) ont peut-être été reçus : pas de renvoi manuel.
const REQUEST_NOT_SENT_CODES = [
  "WHATSAPP_SENDING_DISABLED",
  "WHATSAPP_NOT_CONFIGURED",
  "REQUEST_INVALID",
  "LEASE_EXPIRED",
  ...CONNECTION_NOT_ESTABLISHED_CODES,
];
// Réponse de Graph (code numérique) ou statut HTTP sans ambiguïté. 502 / 504
// sans code (passerelle) restent incertains.
const GRAPH_ERROR_KEY = /^(?:\d+|HTTP_(?:[34]\d\d|50[0135-9]|5[1-9]\d))$/;

/** Vrai si un message en échec peut être renvoyé sans risque de doublon. */
export function isWhatsAppFailureSafeToResend(errorCode) {
  const key = typeof errorCode === "string" ? errorCode : "";
  return GRAPH_ERROR_KEY.test(key) || REQUEST_NOT_SENT_CODES.includes(key);
}

/** Même règle, en filtre Mongo sur errorCode. */
export function safeToResendWhatsAppFilter() {
  return { $or: [{ errorCode: GRAPH_ERROR_KEY }, { errorCode: { $in: REQUEST_NOT_SENT_CODES } }] };
}

/** Clé courte stockée sur le message (« 131026 » ou un code local). */
export function whatsappErrorKey({ code = null, localCode = "", httpStatus = null } = {}) {
  if (code !== null) return String(code);
  if (localCode) return localCode;
  return httpStatus ? `HTTP_${httpStatus}` : "NETWORK_ERROR";
}
