import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  extractWhatsAppWebhookUpdates,
  isWhatsAppOptOutReply,
  processWhatsAppWebhookPayload,
  verifyWhatsAppWebhookSignature,
  whatsappConsentReply,
} from "./whatsappWebhook.js";

const webhookPayload = {
  entry: [{
    changes: [{
      value: {
        statuses: [{
          id: "wamid.sent-1",
          status: "delivered",
          timestamp: "1766000000",
        }],
        messages: [
          {
            from: "21622345678",
            id: "wamid.in-1",
            timestamp: "1766000001",
            type: "text",
            text: { body: "ARRÊT" },
          },
          {
            from: "21697654321",
            id: "wamid.in-2",
            timestamp: "1766000002",
            type: "interactive",
            interactive: { type: "button_reply", button_reply: { id: "STOP", title: "Arreter les messages" } },
          },
        ],
      },
    }],
  }],
};

test("verifies Meta HMAC signatures and rejects malformed or incorrect signatures", () => {
  const body = Buffer.from(JSON.stringify(webhookPayload));
  const secret = "test-app-secret";
  const signature = `sha256=${crypto.createHmac("sha256", secret).update(body).digest("hex")}`;
  assert.equal(verifyWhatsAppWebhookSignature(body, signature, secret), true);
  assert.equal(verifyWhatsAppWebhookSignature(body, signature, "wrong-secret"), false);
  assert.equal(verifyWhatsAppWebhookSignature(body, "invalid", secret), false);
  assert.equal(verifyWhatsAppWebhookSignature("not-raw", signature, secret), false);
});

test("extracts message statuses, text, and button replies from a Meta webhook payload", () => {
  const updates = extractWhatsAppWebhookUpdates(webhookPayload);
  assert.equal(updates.statuses[0].wamid, "wamid.sent-1");
  assert.equal(updates.statuses[0].status, "delivered");
  assert.deepEqual(updates.incoming.map(({ phone, text }) => ({ phone, text })), [
    { phone: "21622345678", text: "ARRÊT" },
    { phone: "21697654321", text: "Arreter les messages" },
  ]);
});

test("processes statuses and incoming opt-out replies idempotently through handlers", async () => {
  const calls = [];
  const result = await processWhatsAppWebhookPayload(webhookPayload, {
    updateStatus: async (status) => calls.push(["status", status.wamid, status.status]),
    recordIncoming: async (message) => calls.push(["incoming", message.wamid]),
    consentReply: async (message) => calls.push([message.consentReply, message.phone]),
  });
  assert.equal(result.statuses.length, 1);
  assert.deepEqual(calls, [
    ["status", "wamid.sent-1", "delivered"],
    ["incoming", "wamid.in-1"],
    ["opt_out", "21622345678"],
    ["incoming", "wamid.in-2"],
    ["opt_out", "21697654321"],
  ]);
  assert.equal(isWhatsAppOptOutReply("Arrêt"), true);
  assert.equal(isWhatsAppOptOutReply("ARRET"), true);
  assert.equal(isWhatsAppOptOutReply("Arrêter les messages"), true);
  assert.equal(isWhatsAppOptOutReply("Bonjour"), false);
});

test("afterIncoming runs for every message after the consent handler, and its failure stops the event (retried)", async () => {
  const calls = [];
  const handlers = {
    updateStatus: async () => {},
    recordIncoming: async (message) => calls.push(["incoming", message.wamid]),
    consentReply: async (message) => calls.push(["consent", message.wamid]),
    afterIncoming: async (message) => calls.push(["inbox", message.wamid]),
  };
  await processWhatsAppWebhookPayload(webhookPayload, handlers);
  assert.deepEqual(calls, [
    ["incoming", "wamid.in-1"], ["consent", "wamid.in-1"], ["inbox", "wamid.in-1"],
    ["incoming", "wamid.in-2"], ["consent", "wamid.in-2"], ["inbox", "wamid.in-2"],
  ]);
  await assert.rejects(
    processWhatsAppWebhookPayload(webhookPayload, { ...handlers, afterIncoming: async () => { throw new Error("db down"); } }),
    /db down/,
  );
});

test("treats the template quick-reply button as an opt-out from its text or its payload", () => {
  const payload = (button) => ({
    entry: [{ changes: [{ value: { messages: [{
      from: "21622345678", id: `wamid.${button.payload}`, timestamp: "1766000003", type: "button", button,
    }] } }] }],
  });
  const byText = extractWhatsAppWebhookUpdates(payload({ text: "Arreter les messages", payload: "btn-0" }));
  assert.equal(byText.incoming[0].optOut, true);
  assert.equal(byText.incoming[0].text, "Arreter les messages");

  const byPayload = extractWhatsAppWebhookUpdates(payload({ text: "Bouton 1", payload: "ARRÊTER LES MESSAGES" }));
  assert.equal(byPayload.incoming[0].optOut, true);

  const notOptOut = extractWhatsAppWebhookUpdates(payload({ text: "Merci", payload: "thanks" }));
  assert.equal(notOptOut.incoming[0].optOut, false);
});

test("compares opt-out replies without case, accents or punctuation", () => {
  for (const reply of [
    "arreter les messages", "Arrêter les messages !", "ARRÊTER-LES-MESSAGES", "  stop  ",
    "Se désabonner", "Unsubscribe", "Arrêter les promotions", "إيقاف",
  ]) {
    assert.equal(isWhatsAppOptOutReply(reply), true, reply);
  }
  for (const reply of ["Stop please", "Merci", "", "Arreter", undefined]) {
    assert.equal(isWhatsAppOptOutReply(reply), reply === "Arreter", String(reply));
  }
});

test("recognises the confirmation buttons, typed yes/no answers and stop requests", () => {
  const button = (id, title) => ({ type: "interactive", interactive: { type: "button_reply", button_reply: { id, title } } });
  assert.equal(whatsappConsentReply(button("WA_OPTOUT_CONFIRM_YES", "Oui, arrêter")), "confirm_yes");
  assert.equal(whatsappConsentReply(button("WA_OPTOUT_CONFIRM_NO", "Non, continuer")), "confirm_no");
  // Titre seul (ancien client qui ne renvoie pas l'id) : même décision.
  assert.equal(whatsappConsentReply({ type: "text", text: { body: "oui, arreter" } }), "confirm_yes");
  assert.equal(whatsappConsentReply({ type: "button", button: { text: "Arreter les messages", payload: "Arreter les messages" } }), "opt_out");
  assert.equal(whatsappConsentReply({ type: "text", text: { body: "Stop" } }), "opt_out");
  assert.equal(whatsappConsentReply({ type: "text", text: { body: "Oui !" } }), "yes_word");
  assert.equal(whatsappConsentReply({ type: "text", text: { body: "non" } }), "no_word");
  assert.equal(whatsappConsentReply({ type: "text", text: { body: "Bonjour, oui je veux m'inscrire" } }), null);
  assert.equal(whatsappConsentReply({ type: "image" }), null);
});

test("marks each incoming message with its consent role", () => {
  const updates = extractWhatsAppWebhookUpdates({ entry: [{ changes: [{ value: { messages: [
    { from: "21622345678", id: "wamid.y", timestamp: "1766000003", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "WA_OPTOUT_CONFIRM_YES", title: "Oui, arrêter" } } },
    { from: "21622345678", id: "wamid.h", timestamp: "1766000004", type: "text", text: { body: "Merci" } },
  ] } }] }] });
  assert.deepEqual(updates.incoming.map(({ consentReply, optOut }) => ({ consentReply, optOut })), [
    { consentReply: "confirm_yes", optOut: false },
    { consentReply: null, optOut: false },
  ]);
});
