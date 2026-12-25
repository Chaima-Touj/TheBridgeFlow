// Traduction des notifications (titre + message) dans la langue de l'interface.
//
// - Notifications récentes : le backend enregistre i18n = { key, params }
//   (clé stable + valeurs brutes : titres, noms, valeur de statut, dates ISO).
//   Le texte vient alors de notifications.items.<key>.* dans les locales.
// - Anciennes notifications (sans i18n, déjà en base) : les titres français
//   connus (formulations actuelles et anciennes) sont reconnus exactement et
//   les valeurs dynamiques sont extraites des modèles de message, puis
//   traduites de la même façon. En français, le texte enregistré est rendu tel
//   quel.
// - Texte inconnu : rendu tel quel.
//
// Les modèles ci-dessous sont des données (texte français écrit par le
// backend), pas des libellés d'interface.

import { formatWhatsAppPhone } from "./whatsappDisplay.js";

const ITEMS = "notifications.items";
const LOCALES = { fr: "fr-FR", en: "en-GB", ar: "ar-TN" };

const baseLang = (language) => {
  const base = String(language || "fr").slice(0, 2).toLowerCase();
  return LOCALES[base] ? base : "fr";
};

export const notificationLocale = (language) => LOCALES[baseLang(language)];

/* ── Modèles « {nom} » sans regex ─────────────────────────────────────────────
   Préfixe et suffixe ancrés (startsWith/endsWith), séparateurs intermédiaires
   cherchés de gauche à droite (indexOf) : temps linéaire, aucun retour arrière. */
function compileTemplate(template) {
  const literals = [];
  const names = [];
  let rest = template;
  for (;;) {
    const open = rest.indexOf("{");
    const close = open < 0 ? -1 : rest.indexOf("}", open);
    if (open < 0 || close < 0) { literals.push(rest); break; }
    literals.push(rest.slice(0, open));
    names.push(rest.slice(open + 1, close));
    rest = rest.slice(close + 1);
  }
  return { literals, names };
}

export function matchTemplate(text, compiled) {
  if (typeof text !== "string") return null;
  const { literals, names } = compiled;
  const first = literals[0];
  const last = literals[literals.length - 1];
  if (!names.length) return text === first ? {} : null;
  if (text.length < first.length + last.length) return null;
  if (!text.startsWith(first) || !text.endsWith(last)) return null;
  const end = text.length - last.length;
  const params = {};
  let cursor = first.length;
  for (let i = 0; i < names.length; i += 1) {
    if (i === names.length - 1) {
      if (cursor > end) return null;
      params[names[i]] = text.slice(cursor, end);
      break;
    }
    const separator = literals[i + 1];
    const stop = text.indexOf(separator, cursor);
    if (stop < 0 || stop + separator.length > end) return null;
    params[names[i]] = text.slice(cursor, stop);
    cursor = stop + separator.length;
  }
  return params;
}

/* ── Notifications déjà enregistrées (texte français) ─────────────────────── */
// Valeur stockée de mode d'entretien → variante de message.
const INTERVIEW_MODE = { "présentiel": "Onsite", "en ligne": "Online", ligne: "Online", undefined: "Online" };

// Message d'entretien par défaut (serveur ou formulaire admin), avec la
// coquille historique « en en ligne ». Expression ancrée, sans quantificateur
// imbriqué : temps linéaire.
const DEFAULT_INTERVIEW_MESSAGE =
  /^Nous vous proposons un entretien le (\d{1,2}\/\d{1,2}\/\d{4}) à (\d{1,2}:\d{2}) en (présentiel|en ligne|ligne|undefined)\. Merci de confirmer votre disponibilité\.$/;
const MEET_LINK = compileTemplate("Rejoindre Google Meet : {url}");

function interviewActor(actorName) {
  if (actorName === "L'administration") return { actor: "admin" };
  if (actorName === "L'étudiant") return { actor: "student" };
  return { actor: "student", studentName: actorName };
}

const interviewStatusEntry = (status, verb) => ({
  key: "interviewStatus",
  title: `Entretien ${status}`,
  params: { status },
  message: `{actorName} a ${verb} l'entretien pour l'offre "{offerTitle}".`,
  adapt: ({ actorName, ...rest }) => ({ ...rest, ...interviewActor(actorName) }),
});

const LEGACY_ENTRIES = [
  { key: "applicationSent", title: "Candidature envoyée", message: "Votre candidature pour l'offre \"{offerTitle}\" a bien été transmise." },
  { key: "applicationNew", title: "Nouvelle candidature", message: "{studentName} a postulé à l'offre \"{offerTitle}\"." },
  { key: "applicationStatus", title: "Mise à jour de candidature", params: { status: "acceptée" }, message: "Bonne nouvelle ! Ta candidature pour \"{offerTitle}\" a été acceptée." },
  { key: "applicationStatus", title: "Mise à jour de candidature", params: { status: "refusée" }, message: "Ta candidature pour \"{offerTitle}\" n'a pas été retenue cette fois." },
  { key: "applicationStatus", title: "Mise à jour de candidature", params: { status: "en cours" }, message: "Ta candidature pour \"{offerTitle}\" est en cours d'examen." },
  { key: "enrollmentCancelled", title: "Inscription annulée", message: "Votre inscription à \"{formationTitle}\" a été annulée par l'administration." },
  { key: "enrollmentNew", title: "Nouvelle inscription à une formation", message: "{studentName} est maintenant inscrit à la formation \"{formationTitle}\"." },
  { key: "enrollmentConfirmed", title: "Inscription confirmée", message: "Votre inscription à \"{formationTitle}\" est confirmée." },
  { key: "enrollmentRequestNew", title: "Nouvelle demande d'inscription", message: "{studentName} a demandé l'inscription à la formation \"{formationTitle}\"." },
  // Ancien titre de la même notification.
  { key: "enrollmentRequestNew", title: "Nouvelle demande de formation", message: "{studentName} a demandé l'inscription à la formation \"{formationTitle}\"." },
  { key: "enrollmentRequestAccepted", title: "Demande d'inscription acceptée", message: "Votre demande d'inscription à \"{formationTitle}\" a été acceptée." },
  { key: "enrollmentRequestRejected", title: "Demande d'inscription refusée", message: "Votre demande d'inscription à \"{formationTitle}\" n'a pas été retenue." },
  // Messages libres (nom / sujet / texte saisis) : seul le titre est traduit.
  { key: "contactMessageNew", title: "Nouveau message depuis le site" },
  { key: "participationRequestNew", title: "Nouvelle demande de participation" },
  { key: "messageNew", title: "Nouveau message de {senderName}" },
  { key: "eventPublished", title: "Un nouvel événement est disponible !", message: "Un nouvel événement vient d'être publié : \"{eventTitle}\"." },
  { key: "eventRecordingAvailable", title: "Enregistrement disponible", message: "L'enregistrement de l'événement \"{eventTitle}\" est maintenant disponible." },
  { key: "eventCancelled", title: "Événement annulé", message: "L'événement \"{eventTitle}\" a été annulé." },
  { key: "eventUpdated", title: "Mise à jour d'un événement", message: "Les informations de l'événement \"{eventTitle}\" ont changé." },
  { key: "eventRegistrationConfirmed", title: "Votre participation est confirmée", message: "Votre participation à l'événement \"{eventTitle}\" a bien été enregistrée." },
  { key: "eventRegistrationConfirmedLegacy", title: "Inscription à l'événement confirmée", message: "Votre inscription à \"{eventTitle}\" est confirmée." },
  { key: "eventRegistrationNew", title: "Nouvelle participation à un événement", message: "{studentName} vient de participer à l'événement \"{eventTitle}\"." },
  { key: "eventRegistrationCancelled", title: "Participation annulée", message: "Votre participation à l'événement \"{eventTitle}\" a été annulée." },
  { key: "eventRegistrationCancelledAdmin", title: "Participation annulée", message: "{studentName} a annulé sa participation à l'événement \"{eventTitle}\"." },
  { key: "interviewProposed", title: "Entretien proposé", interviewMessage: true },
  interviewStatusEntry("confirmé", "confirmé"),
  interviewStatusEntry("annulé", "annulé"),
  interviewStatusEntry("terminé", "mis à jour"),
  { key: "ceremonyWinner", title: "🏆 Vous avez gagné la Cérémonie !", message: "Félicitations, votre projet \"{projectTitle}\" a remporté la Cérémonie {edition} !" },
  { key: "ceremonyResults", title: "Résultats de la Cérémonie", message: "La Cérémonie {edition} est terminée — le projet gagnant est \"{projectTitle}\"." },
  { key: "newsletterSubscriber", title: "Nouvel abonné à la newsletter", message: "{email} s'est abonné à la newsletter." },
].map((entry) => ({
  ...entry,
  titleTemplate: compileTemplate(entry.title),
  messageTemplate: entry.message ? compileTemplate(entry.message) : null,
}));

// Clés dont le message est un texte libre (saisi par une personne) : jamais traduit.
const RAW_MESSAGE_KEYS = new Set(["contactMessageNew", "participationRequestNew", "messageNew"]);

function matchLegacy(title, message) {
  let titleOnly = null;
  for (const entry of LEGACY_ENTRIES) {
    const titleParams = matchTemplate(title, entry.titleTemplate);
    if (!titleParams) continue;
    const base = { key: entry.key, legacy: true };
    if (entry.interviewMessage) return { ...base, params: {}, messageMatched: false, interviewMessage: true };
    if (!entry.messageTemplate) return { ...base, params: { ...titleParams }, messageMatched: false };
    const messageParams = matchTemplate(message, entry.messageTemplate);
    if (messageParams) {
      const params = { ...titleParams, ...entry.params, ...messageParams };
      return { ...base, params: entry.adapt ? entry.adapt(params) : params, messageMatched: true };
    }
    // Titre connu mais message différent : on retient la première entrée et on
    // continue (même titre, autre modèle — ex. « Participation annulée »).
    titleOnly = titleOnly || { ...base, params: { ...titleParams, ...entry.params }, messageMatched: false };
  }
  return titleOnly;
}

function plainParams(params) {
  const out = {};
  if (!params || typeof params !== "object") return out;
  for (const [name, value] of Object.entries(params)) {
    if (["string", "number", "boolean"].includes(typeof value)) out[name] = value;
  }
  return out;
}

// { key, params, legacy, messageMatched } ou null (texte inconnu).
export function resolveNotification(notification) {
  const key = notification?.i18n?.key;
  if (typeof key === "string" && key) {
    return { key, params: plainParams(notification.i18n.params), legacy: false, messageMatched: true };
  }
  return matchLegacy(notification?.title, notification?.message);
}

/* ── Rendu ────────────────────────────────────────────────────────────────── */
const APPLICATION_STATUS = { "acceptée": "Accepted", "refusée": "Rejected", "en cours": "InReview" };
const INTERVIEW_STATUS = { "confirmé": "Confirmed", "annulé": "Cancelled", "terminé": "Completed" };

function formatInterviewDate(iso, language) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return null;
  const locale = notificationLocale(language);
  return {
    date: date.toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric", numberingSystem: "latn" }),
    time: date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" }),
  };
}

// Message d'entretien enregistré : chaque bloc reconnu (texte par défaut, lien
// Meet des premières versions) est traduit, le texte saisi par l'admin reste.
function translateInterviewMessage(message, tr) {
  if (typeof message !== "string") return message;
  return message.split("\n\n").map((block) => {
    const defaultMatch = DEFAULT_INTERVIEW_MESSAGE.exec(block);
    if (defaultMatch) {
      const [, date, time, mode] = defaultMatch;
      return tr(`${ITEMS}.interviewProposed.message${INTERVIEW_MODE[mode] || "Online"}`, { date, time }, block);
    }
    const meet = matchTemplate(block, MEET_LINK);
    if (meet) return tr(`${ITEMS}.interviewProposed.meetLink`, meet, block);
    return block;
  }).join("\n\n");
}

function renderResolved(resolved, stored, t, language) {
  const { key, params } = resolved;
  const base = `${ITEMS}.${key}`;
  const tr = (path, values, fallback) => {
    const out = t(path, values);
    return typeof out === "string" && out && out !== path ? out : fallback;
  };
  const keepMessage = !resolved.messageMatched || RAW_MESSAGE_KEYS.has(key);

  if (key === "pfePackCallbackReminder") {
    const when = formatInterviewDate(params.callbackAt, language);
    const programKey = params.program === "summer-camp" ? "summerCamp" : "pfePack";
    return {
      title: tr(`${base}.title`, params, stored.title),
      message: when
        ? tr(`${base}.message`, {
          ...params,
          program: tr(`adminPfePack.programs.${programKey}`, {}, params.program),
          ...when,
        }, stored.message)
        : stored.message,
    };
  }

  if (key === "whatsappMessage") {
    // Numéro inconnu : le message cite le numéro à la place du nom. En arabe,
    // le numéro est isolé (LRI … PDI) pour garder « +216 » devant les chiffres.
    const phone = params.phone ? formatWhatsAppPhone(params.phone) : "";
    const shownPhone = phone && baseLang(language) === "ar" ? `\u2066${phone}\u2069` : phone;
    const values = { ...params, name: String(params.name || "").trim() || shownPhone };
    return {
      title: tr(`${base}.title`, values, stored.title),
      message: values.name ? tr(`${base}.message`, values, stored.message) : stored.message,
    };
  }

  if (key === "applicationStatus") {
    const variant = APPLICATION_STATUS[params.status];
    return {
      title: tr(`${base}.title`, params, stored.title),
      message: variant && !keepMessage ? tr(`${base}.message${variant}`, params, stored.message) : stored.message,
    };
  }

  if (key === "interviewProposed") {
    const title = tr(`${base}.title`, params, stored.title);
    if (resolved.interviewMessage) return { title, message: translateInterviewMessage(stored.message, tr) };
    const when = formatInterviewDate(params.scheduledAt, language);
    if (params.custom || !when) return { title, message: stored.message };
    const variant = INTERVIEW_MODE[params.mode] || "Online";
    return { title, message: tr(`${base}.message${variant}`, { ...params, ...when }, stored.message) };
  }

  if (key === "interviewStatus") {
    const variant = INTERVIEW_STATUS[params.status];
    if (!variant) return stored;
    const actor = params.actor === "student" ? "Student" : "Admin";
    const values = {
      ...params,
      studentName: params.studentName || tr(`${base}.studentFallback`, {}, ""),
      offerTitle: params.offerTitle || tr("adminOffers.typeStage", {}, ""),
    };
    return {
      title: tr(`${base}.title${variant}`, values, stored.title),
      message: keepMessage ? stored.message : tr(`${base}.message${actor}${variant}`, values, stored.message),
    };
  }

  return {
    title: tr(`${base}.title`, params, stored.title),
    message: keepMessage ? stored.message : tr(`${base}.message`, params, stored.message),
  };
}

// Titre et message à afficher pour la langue courante : { title, message }.
export function localizeNotification(notification, t, language) {
  const stored = { title: notification?.title ?? "", message: notification?.message ?? "" };
  const resolved = resolveNotification(notification);
  if (!resolved || typeof t !== "function") return stored;
  if (resolved.legacy && baseLang(language) === "fr") return stored;
  return renderResolved(resolved, stored, t, language);
}

/* ── Catégorie (icône) ────────────────────────────────────────────────────── */
const CATEGORY_BY_KEY = {
  interviewProposed: "interview",
  interviewStatus: "interview",
  messageNew: "message",
  contactMessageNew: "message",
  whatsappMessage: "message",
  enrollmentRequestAccepted: "award",
  ceremonyWinner: "award",
  applicationSent: "application",
  applicationNew: "application",
  applicationStatus: "application",
};

// "interview" | "message" | "award" | "application" | null — d'après la clé,
// sinon d'après les mots du titre enregistré (notifications non reconnues).
export function notificationCategory(notification) {
  const resolved = resolveNotification(notification);
  if (resolved && CATEGORY_BY_KEY[resolved.key]) return CATEGORY_BY_KEY[resolved.key];
  if (resolved) return null;
  const title = String(notification?.title || "").toLowerCase();
  if (title.includes("entretien") || title.includes("interview")) return "interview";
  if (title.includes("message")) return "message";
  if (title.includes("acceptée") || title.includes("félicitation")) return "award";
  if (title.includes("candidature")) return "application";
  return null;
}

// Recherche : texte affiché (langue courante) ou texte français enregistré.
export function notificationMatches(notification, localized, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  return [localized?.title, localized?.message, notification?.title, notification?.message]
    .some((value) => typeof value === "string" && value.toLowerCase().includes(q));
}

/* ── Date relative (« À l'instant », « Hier »…) ───────────────────────────── */
export function formatNotificationTime(dateStr, t, language, { now = Date.now(), month = "long" } = {}) {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "";
  const diff = now - date.getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return t("notificationPanel.timeJustNow");
  if (mins < 60) return t("notificationPanel.timeMinutesAgo", { count: mins });
  if (hours < 24) return t("notificationPanel.timeHoursAgo", { count: hours });
  if (days === 1) return t("dashboard.student.yesterday");
  if (days < 7) return t("dashboard.student.daysAgo", { count: days });
  return date.toLocaleDateString(notificationLocale(language), { day: "numeric", month, numberingSystem: "latn" });
}
