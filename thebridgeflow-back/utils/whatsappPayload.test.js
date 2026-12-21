import assert from "node:assert/strict";
import test from "node:test";
import { buildWhatsAppTemplatePayload } from "./whatsappPayload.js";

test("builds the approved French news template payload with a canonical recipient", () => {
  assert.deepEqual(buildWhatsAppTemplatePayload({
    to: "+216 12 345 678",
    title: "Nouvelle actualité",
    url: "https://9antra.tn/blog/news-id",
  }), {
    messaging_product: "whatsapp",
    to: "21612345678",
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
    to: "21612345678", title: " ", url: "https://9antra.tn/blog/id",
  }), /news title/);
  assert.throws(() => buildWhatsAppTemplatePayload({
    to: "21612345678", title: "Titre", url: "/blog/id",
  }), /absolute news URL/);
});

test("removes line breaks, tabs, and long whitespace runs from both template parameters", () => {
  const payload = buildWhatsAppTemplatePayload({
    to: "21612345678",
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
