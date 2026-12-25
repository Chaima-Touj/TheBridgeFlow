/* ── Configuration WhatsApp Cloud API (variables d'environnement) ───────────
   Aucune valeur n'est codée en dur ni journalisée : seuls les NOMS des
   variables manquantes apparaissent dans les avertissements. */

export const DEFAULT_WHATSAPP_API_VERSION = "v27.0";
// Compte Meta non vérifié : 250 destinataires distincts par 24 h glissantes.
export const DEFAULT_WHATSAPP_DAILY_LIMIT = 250;

const REQUIRED_VARIABLES = ["WA_TOKEN", "WA_PHONE_NUMBER_ID", "WA_VERIFY_TOKEN", "WA_APP_SECRET"];

const RETRY_BASE_MS = 15_000;
const RETRY_MAX_MS = 60 * 60_000;

function present(value) {
  return typeof value === "string" && value.trim() !== "";
}

export function whatsappApiConfig(env = process.env) {
  return {
    token: env.WA_TOKEN,
    phoneNumberId: env.WA_PHONE_NUMBER_ID,
    apiVersion: present(env.WA_API_VERSION) ? env.WA_API_VERSION.trim() : DEFAULT_WHATSAPP_API_VERSION,
  };
}

/**
 * Masque le token WhatsApp dans un texte (message d'erreur, journal) : certaines
 * erreurs recopient la valeur d'un en-tête, donc le token.
 */
export function redactWhatsAppToken(text, env = process.env) {
  const value = String(text ?? "");
  const token = typeof env.WA_TOKEN === "string" ? env.WA_TOKEN : "";
  const variants = [...new Set([token, token.trim()])].filter((item) => item.length >= 8);
  return variants.reduce((result, item) => result.split(item).join("[WA_TOKEN]"), value);
}

export function isWhatsAppSendConfigured(env = process.env) {
  const { token, phoneNumberId } = whatsappApiConfig(env);
  return env.WA_SEND_ENABLED === "true" && present(token) && present(phoneNumberId);
}

function parseDailyLimit(value) {
  if (!present(value)) return null;
  const limit = Number(value);
  return Number.isInteger(limit) && limit > 0 ? limit : NaN;
}

export function whatsappDailyLimit(env = process.env) {
  const limit = parseDailyLimit(env.WA_DAILY_LIMIT);
  return limit === null || Number.isNaN(limit) ? DEFAULT_WHATSAPP_DAILY_LIMIT : limit;
}

/** Avertissements lisibles, sans aucune valeur secrète. */
export function getWhatsAppConfigWarnings(env = process.env) {
  const warnings = [];
  if (env.WA_SEND_ENABLED !== "true") {
    warnings.push("WA_SEND_ENABLED n'est pas à \"true\" : aucun message WhatsApp ne sera envoyé (les messages restent en file d'attente).");
  }
  const missing = REQUIRED_VARIABLES.filter((name) => !present(env[name]));
  if (missing.length) {
    warnings.push(`Variable(s) WhatsApp manquante(s) : ${missing.join(", ")}.`);
  }
  if (Number.isNaN(parseDailyLimit(env.WA_DAILY_LIMIT))) {
    warnings.push(`WA_DAILY_LIMIT doit être un entier positif : ${DEFAULT_WHATSAPP_DAILY_LIMIT} utilisé.`);
  }
  return warnings;
}

export function logWhatsAppConfigWarnings(env = process.env, logger = console) {
  const warnings = getWhatsAppConfigWarnings(env);
  for (const warning of warnings) logger.warn(`⚠️  [whatsapp] ${warning}`);
  if (!warnings.length) {
    logger.log(`✅ [whatsapp] Envoi activé (Graph ${whatsappApiConfig(env).apiVersion}, plafond ${whatsappDailyLimit(env)} destinataires / 24 h).`);
  }
  return warnings;
}

/** Délai avant le prochain essai : 15 s, 30 s, 1 min… plafonné à 1 h. */
export function whatsappRetryDelayMs(attempt) {
  const exponent = Math.max(0, Math.min(Number(attempt) - 1 || 0, 20));
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * (2 ** exponent));
}

/**
 * Nombre de jours (approximatif) nécessaires pour toucher `recipients`
 * personnes avec un plafond de `dailyLimit` par 24 h, alors que `usedInWindow`
 * destinataires ont déjà été contactés dans la fenêtre actuelle.
 */
export function estimateWhatsAppSendDays({ recipients, dailyLimit, usedInWindow = 0 }) {
  if (!(recipients > 0)) return 0;
  const limit = Math.max(1, dailyLimit || DEFAULT_WHATSAPP_DAILY_LIMIT);
  return Math.ceil((Math.max(0, usedInWindow) + recipients) / limit);
}
