import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  extractWhatsAppWebhookUpdates,
  isWhatsAppOptOutReply,
  processWhatsAppWebhookPayload,
  verifyWhatsAppWebhookSignature,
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
            from: "21612345678",
            id: "wamid.in-1",
            timestamp: "1766000001",
            type: "text",
            text: { body: "ARRÊT" },
          },
          {
            from: "21687654321",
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
    { phone: "21612345678", text: "ARRÊT" },
    { phone: "21687654321", text: "Arreter les messages" },
  ]);
});

test("processes statuses and incoming opt-out replies idempotently through handlers", async () => {
  const calls = [];
  const result = await processWhatsAppWebhookPayload(webhookPayload, {
    updateStatus: async (status) => calls.push(["status", status.wamid, status.status]),
    recordIncoming: async (message) => calls.push(["incoming", message.wamid]),
    optOut: async (message) => calls.push(["optout", message.phone]),
  });
  assert.equal(result.statuses.length, 1);
  assert.deepEqual(calls, [
    ["status", "wamid.sent-1", "delivered"],
    ["incoming", "wamid.in-1"],
    ["optout", "21612345678"],
    ["incoming", "wamid.in-2"],
    ["optout", "21687654321"],
  ]);
  assert.equal(isWhatsAppOptOutReply("Arrêt"), true);
  assert.equal(isWhatsAppOptOutReply("ARRET"), true);
  assert.equal(isWhatsAppOptOutReply("Arrêter les messages"), true);
  assert.equal(isWhatsAppOptOutReply("Bonjour"), false);
});
