import { normalizeWhatsAppPhone } from "./whatsappPhone.js";

function sanitizeTemplateTitle(value) {
  return value.replace(/\s+/g, " ").trim();
}

function sanitizeTemplateUrl(value) {
  return value.replace(/\s+/g, "").trim();
}

export function buildWhatsAppTemplatePayload({ to, title, url }) {
  const phone = normalizeWhatsAppPhone(to);
  if (!phone) throw new TypeError("A valid Tunisian WhatsApp number is required.");
  if (typeof title !== "string") throw new TypeError("A news title is required.");
  const cleanTitle = sanitizeTemplateTitle(title);
  if (!cleanTitle) throw new TypeError("A news title is required.");
  if (typeof url !== "string") throw new TypeError("An absolute news URL is required.");
  let absoluteUrl;
  try {
    absoluteUrl = new URL(sanitizeTemplateUrl(url)).toString();
  } catch {
    throw new TypeError("An absolute news URL is required.");
  }
  if (!["http:", "https:"].includes(new URL(absoluteUrl).protocol)) {
    throw new TypeError("The news URL must use HTTP or HTTPS.");
  }

  return {
    messaging_product: "whatsapp",
    to: phone,
    type: "template",
    template: {
      name: "actualite_9antra",
      language: { code: "fr" },
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: cleanTitle },
          { type: "text", text: absoluteUrl },
        ],
      }],
    },
  };
}

/* ── Messages de session (réponse dans la fenêtre de 24 h) ─────────────────
   Pas de template : texte libre ou message interactif à boutons, autorisés
   uniquement en réponse à un message de l'étudiant de moins de 24 h. */

export const WHATSAPP_OPT_OUT_CONFIRM_YES_ID = "WA_OPTOUT_CONFIRM_YES";
export const WHATSAPP_OPT_OUT_CONFIRM_NO_ID = "WA_OPTOUT_CONFIRM_NO";

export const WHATSAPP_CONSENT_MESSAGES = Object.freeze({
  question: "Voulez-vous vraiment ne plus recevoir les actualités de 9antra.tn sur WhatsApp ?",
  yesTitle: "Oui, arrêter",
  noTitle: "Non, continuer",
  stopped: "C'est noté, vous ne recevrez plus nos messages. Vous pouvez les réactiver depuis votre compte sur 9antra.tn.",
  continued: "Parfait, vous continuerez à recevoir nos actualités.",
  alreadyStopped: "Votre demande d'arrêt a déjà été prise en compte : vous ne recevez plus nos messages. Vous pouvez les réactiver depuis votre compte sur 9antra.tn.",
});

function sessionRecipient(to) {
  const phone = normalizeWhatsAppPhone(to);
  if (!phone) throw new TypeError("A valid Tunisian WhatsApp number is required.");
  return phone;
}

function messageBody(body, max) {
  if (typeof body !== "string" || !body.trim()) throw new TypeError("A message body is required.");
  if (body.length > max) throw new TypeError(`The message body is limited to ${max} characters.`);
  return body.trim();
}

export function buildWhatsAppTextPayload({ to, body }) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: sessionRecipient(to),
    type: "text",
    text: { preview_url: false, body: messageBody(body, 4096) },
  };
}

// Boutons de réponse : 1 à 3, titre de 20 caractères au plus (limites Meta).
export function buildWhatsAppButtonsPayload({ to, body, buttons }) {
  if (!Array.isArray(buttons) || buttons.length < 1 || buttons.length > 3) {
    throw new TypeError("An interactive message needs 1 to 3 buttons.");
  }
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: sessionRecipient(to),
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: messageBody(body, 1024) },
      action: {
        buttons: buttons.map(({ id, title }) => {
          if (typeof id !== "string" || !id || id.length > 256) throw new TypeError("Each button needs an id.");
          if (typeof title !== "string" || !title.trim() || [...title].length > 20) {
            throw new TypeError("Each button title must be 1 to 20 characters long.");
          }
          return { type: "reply", reply: { id, title } };
        }),
      },
    },
  };
}

export function buildWhatsAppOptOutConfirmationPayload(to) {
  return buildWhatsAppButtonsPayload({
    to,
    body: WHATSAPP_CONSENT_MESSAGES.question,
    buttons: [
      { id: WHATSAPP_OPT_OUT_CONFIRM_YES_ID, title: WHATSAPP_CONSENT_MESSAGES.yesTitle },
      { id: WHATSAPP_OPT_OUT_CONFIRM_NO_ID, title: WHATSAPP_CONSENT_MESSAGES.noTitle },
    ],
  });
}
