import Notification from "../models/notification.model.js";
import User from "../models/users.model.js";
import emailService from "./email.service.js";

/* ── Traduction des notifications ────────────────────────────────────────────
   Chaque notification porte une clé stable (notifications.items.<clé> dans les
   locales du front) et ses valeurs dynamiques brutes : titres, noms, valeur de
   statut (jamais son libellé français), dates en ISO. Le front traduit avec
   ces données ; title/message restent en français pour les emails, la
   recherche et les anciens clients. */
export const NOTIFICATION_I18N_KEYS = Object.freeze([
  "applicationSent",
  "applicationNew",
  "applicationStatus",
  "enrollmentCancelled",
  "enrollmentNew",
  "enrollmentConfirmed",
  "enrollmentRequestNew",
  "enrollmentRequestAccepted",
  "enrollmentRequestRejected",
  "contactMessageNew",
  "eventPublished",
  "newsPublished",
  "eventRecordingAvailable",
  "eventCancelled",
  "eventUpdated",
  "eventRegistrationConfirmed",
  "eventRegistrationNew",
  "eventRegistrationCancelled",
  "eventRegistrationCancelledAdmin",
  "interviewProposed",
  "interviewStatus",
  "ceremonyWinner",
  "ceremonyResults",
  "messageNew",
  "newsletterSubscriber",
  "pfePackCallbackReminder",
  "whatsappMessage",
]);

function cleanParam(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return String(value);
}

// Construit le sous-document i18n : valeurs scalaires uniquement (les dates
// deviennent des chaînes ISO, les ObjectId des chaînes), sans clés vides.
export function notificationI18n(key, params = {}) {
  const cleaned = {};
  for (const [name, value] of Object.entries(params || {})) {
    const next = cleanParam(value);
    if (next !== undefined) cleaned[name] = next;
  }
  return Object.keys(cleaned).length ? { key, params: cleaned } : { key };
}

// Message d'entretien pré-rempli par le formulaire admin (ou texte par défaut
// du serveur) : « Nous vous proposons un entretien le JJ/MM/AAAA à HH:MM en … ».
// Reconnu pour être retraduit ; tout autre texte saisi reste tel quel.
const DEFAULT_INTERVIEW_MESSAGE =
  /^Nous vous proposons un entretien le \d{1,2}\/\d{1,2}\/\d{4} à \d{1,2}:\d{2} en (?:présentiel|en ligne|ligne)\. Merci de confirmer votre disponibilité\.$/;

export function isDefaultInterviewMessage(text) {
  return typeof text === "string" && text.length <= 300 && DEFAULT_INTERVIEW_MESSAGE.test(text.trim());
}

async function sendEmailSafely(method, email, data) {
  if (!email || !method || typeof emailService[method] !== "function") return { success: false };
  try {
    const result = await emailService[method](email, data);
    if (result?.success === false) {
      console.error("[notification] Email dispatch failed", {
        method,
        message: result.error,
      });
    }
    return result;
  } catch (error) {
    console.error("[notification] Email dispatch failed", {
      method,
      message: error.message,
    });
    return { success: false, error: error.message };
  }
}

export async function notifyUser({
  userId,
  email,
  notification,
  emailMethod,
  emailData,
}) {
  try {
    await Notification.create({ userId, ...notification });
  } catch (error) {
    console.error("[notification] Dashboard notification creation failed", {
      userId: String(userId),
      message: error.message,
    });
  }

  return sendEmailSafely(emailMethod, email, emailData);
}

export async function notifyUsers(users, options) {
  const uniqueUsers = [...new Map(users.map((user) => [String(user._id), user])).values()];
  return Promise.all(uniqueUsers.map((user) => notifyUser({
    userId: user._id,
    email: user.email,
    ...options(user),
  })));
}

export async function notifyAdmins(options) {
  let admins;
  try {
    admins = await User.find({ role: "admin", isVerified: true, isActive: true })
      .select("name email")
      .lean();
  } catch (error) {
    console.error("[notification] Failed to load admin recipients", { message: error.message });
    return;
  }
  await notifyUsers(admins, options);
}

export async function getActiveStudents() {
  return User.find({ role: "étudiant", isVerified: true, isActive: true })
    .select("name email")
    .lean();
}

export async function notifyActiveStudents(options) {
  let students;
  try {
    students = await getActiveStudents();
  } catch (error) {
    console.error("[notification] Failed to load student recipients", { message: error.message });
    return;
  }
  await notifyUsers(students, options);
}
