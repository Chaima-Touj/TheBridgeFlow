import assert from "node:assert/strict";
import test from "node:test";
import {
  buildWhatsAppButtonsPayload,
  buildWhatsAppOptOutConfirmationPayload,
  buildWhatsAppTemplatePayload,
  buildWhatsAppTextPayload,
  WHATSAPP_CONSENT_MESSAGES,
} from "./whatsappPayload.js";

test("builds the approved French news template payload with a canonical recipient", () => {
  assert.deepEqual(buildWhatsAppTemplatePayload({
    to: "+216 22 345 678",
    title: "Nouvelle actualité",
    url: "https://9antra.tn/blog/news-id",
  }), {
    messaging_product: "whatsapp",
    to: "21622345678",
    type: "template",
    template: {
      name: "actualite_9antra",
      language: { code: "fr" },
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: "Nouvelle actualité" },
          { type: "text", text: "https://9antra.tn/blog/news-id" },
        ],
      }],
    },
  });
});

test("rejects invalid recipients, empty titles, and relative URLs", () => {
  assert.throws(() => buildWhatsAppTemplatePayload({
    to: "123", title: "Titre", url: "https://9antra.tn/blog/id",
  }), /valid Tunisian WhatsApp number/);
  assert.throws(() => buildWhatsAppTemplatePayload({
    to: "21622345678", title: " ", url: "https://9antra.tn/blog/id",
  }), /news title/);
  assert.throws(() => buildWhatsAppTemplatePayload({
    to: "21622345678", title: "Titre", url: "/blog/id",
  }), /absolute news URL/);
});

test("removes line breaks, tabs, and long whitespace runs from both template parameters", () => {
  const payload = buildWhatsAppTemplatePayload({
    to: "21622345678",
    title: " Nouvelle\r\n\t   actualité     à partager ",
    url: " https://9antra.tn/\r\n\tblog/actualites     /article-1 ",
  });

  assert.deepEqual(payload.template.components[0].parameters, [
    { type: "text", text: "Nouvelle actualité à partager" },
    { type: "text", text: "https://9antra.tn/blog/actualites/article-1" },
  ]);
  for (const { text } of payload.template.components[0].parameters) {
    assert.doesNotMatch(text, /[\r\n\t]/);
    assert.doesNotMatch(text, / {5,}/);
  }
});

test("asks for confirmation with an interactive message and two reply buttons (not a template)", () => {
  assert.deepEqual(buildWhatsAppOptOutConfirmationPayload("+216 22 345 678"), {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "21622345678",
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: "Voulez-vous vraiment ne plus recevoir les actualités de 9antra.tn sur WhatsApp ?" },
      action: {
        buttons: [
          { type: "reply", reply: { id: "WA_OPTOUT_CONFIRM_YES", title: "Oui, arrêter" } },
          { type: "reply", reply: { id: "WA_OPTOUT_CONFIRM_NO", title: "Non, continuer" } },
        ],
      },
    },
  });
});

test("sends short confirmations as plain text without link preview", () => {
  assert.deepEqual(buildWhatsAppTextPayload({ to: "21622345678", body: WHATSAPP_CONSENT_MESSAGES.continued }), {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "21622345678",
    type: "text",
    text: { preview_url: false, body: "Parfait, vous continuerez à recevoir nos actualités." },
  });
});

test("enforces Meta's limits on interactive buttons", () => {
  const to = "21622345678";
  assert.throws(() => buildWhatsAppButtonsPayload({ to, body: "x", buttons: [] }), /1 to 3 buttons/);
  assert.throws(() => buildWhatsAppButtonsPayload({ to, body: "x", buttons: [{ id: "a", title: "x".repeat(21) }] }), /20 characters/);
  assert.throws(() => buildWhatsAppButtonsPayload({ to: "71234567", body: "x", buttons: [{ id: "a", title: "ok" }] }), /valid Tunisian/);
  assert.throws(() => buildWhatsAppTextPayload({ to, body: " " }), /body is required/);
});
