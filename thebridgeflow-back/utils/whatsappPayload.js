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
