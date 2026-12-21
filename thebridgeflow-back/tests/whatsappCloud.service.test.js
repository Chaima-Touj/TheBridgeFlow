import assert from "node:assert/strict";
import test from "node:test";
import { sendWhatsAppTemplate } from "../services/whatsappCloud.service.js";

test("sends a template request through the injected fetch without contacting Meta", async () => {
  process.env.WA_TOKEN = "test-token";
  process.env.WA_PHONE_NUMBER_ID = "test-phone-id";
  process.env.WA_API_VERSION = "v23.0";
  process.env.WA_SEND_ENABLED = "true";
  let request;
  const wamid = await sendWhatsAppTemplate({
    phone: "21612345678",
    title: "Test article",
    url: "https://9antra.tn/blog/test-id",
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.mock-1" }] }) };
    },
  });

  assert.equal(wamid, "wamid.mock-1");
  assert.equal(request.url, "https://graph.facebook.com/v23.0/test-phone-id/messages");
  assert.equal(request.options.headers.Authorization, "Bearer test-token");
  assert.deepEqual(JSON.parse(request.options.body), {
    messaging_product: "whatsapp",
    to: "21612345678",
    type: "template",
    template: {
      name: "actualite_9antra",
      language: { code: "fr" },
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: "Test article" },
          { type: "text", text: "https://9antra.tn/blog/test-id" },
        ],
      }],
    },
  });
});

test("surfaces API status and error code without logging or exposing the response body", async () => {
  await assert.rejects(() => sendWhatsAppTemplate({
    phone: "21612345678",
    title: "Test article",
    url: "https://9antra.tn/blog/test-id",
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      json: async () => ({ error: { code: 4, message: "private provider detail" } }),
    }),
  }), (error) => {
    assert.equal(error.statusCode, 429);
    assert.equal(error.errorCode, "4");
    assert.equal(error.message.includes("private provider detail"), false);
    return true;
  });
});

test("keeps live sending disabled unless explicitly enabled", async () => {
  process.env.WA_SEND_ENABLED = "false";
  let called = false;
  await assert.rejects(() => sendWhatsAppTemplate({
    phone: "21612345678",
    title: "Test article",
    url: "https://9antra.tn/blog/test-id",
    fetchImpl: async () => { called = true; },
  }), (error) => error.code === "WHATSAPP_SENDING_DISABLED");
  assert.equal(called, false);
});
