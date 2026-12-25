import assert from "node:assert/strict";
import test from "node:test";
import {
  buildWhatsAppClaimFilter,
  describeSendError,
  sendWhatsAppTemplate,
  whatsappFailureUpdate,
  whatsappThrottleDelayMs,
} from "../services/whatsappCloud.service.js";

test("sends a template request through the injected fetch without contacting Meta", async () => {
  process.env.WA_TOKEN = "test-token";
  process.env.WA_PHONE_NUMBER_ID = "test-phone-id";
  process.env.WA_API_VERSION = "v23.0";
  process.env.WA_SEND_ENABLED = "true";
  let request;
  const wamid = await sendWhatsAppTemplate({
    phone: "21622345678",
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
    to: "21622345678",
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

test("keeps the Error message generic and exposes Meta's code, subcode, message and fbtrace_id separately", async () => {
  await assert.rejects(() => sendWhatsAppTemplate({
    phone: "21622345678",
    title: "Test article",
    url: "https://9antra.tn/blog/test-id",
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      json: async () => ({
        error: { code: 4, error_subcode: 2494055, message: "private provider detail", fbtrace_id: "trace-1" },
      }),
    }),
  }), (error) => {
    assert.equal(error.statusCode, 429);
    assert.equal(error.errorCode, "4");
    assert.equal(error.message.includes("private provider detail"), false);
    assert.equal(error.message.includes("test-token"), false);
    assert.deepEqual(describeSendError(error), {
      httpStatus: 429,
      code: 4,
      subcode: 2494055,
      message: "private provider detail",
      fbtraceId: "trace-1",
      localCode: "",
    });
    return true;
  });
});

test("keeps live sending disabled unless explicitly enabled", async () => {
  process.env.WA_SEND_ENABLED = "false";
  let called = false;
  await assert.rejects(() => sendWhatsAppTemplate({
    phone: "21622345678",
    title: "Test article",
    url: "https://9antra.tn/blog/test-id",
    fetchImpl: async () => { called = true; },
  }), (error) => error.code === "WHATSAPP_SENDING_DISABLED");
  assert.equal(called, false);
});

test("defaults to Graph API v27.0 when WA_API_VERSION is not set", async () => {
  process.env.WA_SEND_ENABLED = "true";
  delete process.env.WA_API_VERSION;
  let requestedUrl;
  await sendWhatsAppTemplate({
    phone: "21622345678",
    title: "Test article",
    url: "https://9antra.tn/blog/test-id",
    fetchImpl: async (url) => {
      requestedUrl = url;
      return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.mock-2" }] }) };
    },
  });
  assert.equal(requestedUrl, "https://graph.facebook.com/v27.0/test-phone-id/messages");
});

test("never resends on its own a send that may have arrived (timeout, connection reset), but slows the queue", () => {
  const network = describeSendError(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }));
  assert.equal(network.localCode, "ECONNRESET");
  assert.equal(network.httpStatus, null);
  const reset = whatsappFailureUpdate(network, 1);
  assert.equal(reset.decision, "uncertain");
  assert.equal(reset.outcome, "failed");
  assert.equal(reset.slowDown, true);
  assert.equal(reset.update.$set.status, "failed");

  const timeout = describeSendError(Object.assign(new Error("timed out"), { name: "TimeoutError", code: 23 }));
  assert.equal(timeout.localCode, "TIMEOUT");
  const timedOut = whatsappFailureUpdate(timeout, 1);
  assert.equal(timedOut.outcome, "failed");
  assert.equal(timedOut.update.$set.errorCode, "TIMEOUT");

  // Gateway 504 sans réponse de Graph : peut-être reçu aussi.
  assert.equal(whatsappFailureUpdate({ httpStatus: 504 }, 1).outcome, "failed");
});

test("retries on its own a connection that was never established", () => {
  const refused = describeSendError(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }));
  const result = whatsappFailureUpdate(refused, 1);
  assert.equal(result.outcome, "retry");
  assert.equal(result.slowDown, true);
  assert.equal(result.update.$set.status, "pending");
});

test("tags a request that cannot be built as REQUEST_INVALID and never calls Meta", async () => {
  process.env.WA_SEND_ENABLED = "true";
  process.env.WA_PHONE_NUMBER_ID = "test-phone-id";
  let called = false;
  const fetchImpl = async () => { called = true; };
  // Token copié avec un caractère invisible (U+200B) ou un retour à la ligne
  // suivi d'un autre en-tête : refusé avant l'envoi, sans jamais recopier le token.
  for (const token of ["test-token-value\u200b", "test-token-value\r\nX-Other: 1"]) {
    process.env.WA_TOKEN = token;
    await assert.rejects(
      () => sendWhatsAppTemplate({ phone: "21622345678", title: "Test", url: "https://9antra.tn/blog/x", fetchImpl }),
      (error) => {
        assert.equal(error.code, "REQUEST_INVALID");
        assert.equal(error.message.includes("test-token"), false);
        const info = describeSendError(error);
        assert.equal(info.message.includes("test-token"), false);
        assert.equal(whatsappFailureUpdate(info, 1).outcome, "paused");
        return true;
      },
    );
  }
  process.env.WA_TOKEN = "test-token";
  // CLIENT_URL sans schéma : URL de l'actualité invalide.
  await assert.rejects(
    () => sendWhatsAppTemplate({ phone: "21622345678", title: "Test", url: "9antra.tn/blog/x", fetchImpl }),
    (error) => error.code === "REQUEST_INVALID",
  );
  assert.equal(called, false);
});

test("retries the pair rate limit (131056) for that message only, with backoff", () => {
  const now = new Date("2026-12-24T10:00:00.000Z");
  const first = whatsappFailureUpdate({ code: 131056, httpStatus: 400, message: "pair rate limit" }, 1, now);
  assert.equal(first.outcome, "retry");
  assert.equal(first.slowDown, false);
  assert.equal(first.update.$set.status, "pending");
  assert.equal(first.update.$set.nextAttemptAt.getTime(), now.getTime() + 15_000);
  assert.equal(first.update.$set.errorCode, "131056");
  assert.equal(first.update.$set.errorMessage, "pair rate limit");

  const last = whatsappFailureUpdate({ code: 131056, httpStatus: 400, message: "pair rate limit" }, 8, now);
  assert.equal(last.outcome, "failed");
  assert.equal(last.update.$set.status, "failed");
});

test("slows the whole queue on account rate limits (130429…) without consuming the attempt", () => {
  for (const code of [130429, 131048, 4, 80007]) {
    const result = whatsappFailureUpdate({ code, httpStatus: 400, message: "rate limit" }, 8);
    assert.equal(result.outcome, "throttled", String(code));
    assert.equal(result.slowDown, true);
    assert.equal(result.update.$set.status, "pending");
    assert.deepEqual(result.update.$inc, { attempts: -1 });
  }
});

test("also slows the queue during a Meta outage but still counts the attempt", () => {
  const result = whatsappFailureUpdate({ httpStatus: 503, message: "unavailable" }, 2);
  assert.equal(result.outcome, "retry");
  assert.equal(result.slowDown, true);
  assert.equal(result.update.$inc, undefined);
  // Même avec un code Graph non répertorié : chaque message n'épuise pas ses
  // essais pendant une maintenance côté Meta.
  const coded = whatsappFailureUpdate({ code: 999999, httpStatus: 500, message: "maintenance" }, 2);
  assert.equal(coded.outcome, "retry");
  assert.equal(coded.slowDown, true);
});

test("waits longer after each consecutive rate-limit incident, up to one hour", () => {
  assert.equal(whatsappThrottleDelayMs(1), 30_000);
  assert.equal(whatsappThrottleDelayMs(2), 60_000);
  assert.equal(whatsappThrottleDelayMs(20), 60 * 60_000);
});

test("pauses the queue on token and permission errors without consuming the attempt", () => {
  for (const code of [190, 10, 200]) {
    const result = whatsappFailureUpdate({ code, httpStatus: 401, message: "token", fbtraceId: "t" }, 3);
    assert.equal(result.outcome, "paused");
    assert.equal(result.update.$set.status, "pending");
    assert.deepEqual(result.update.$inc, { attempts: -1 });
    assert.equal(result.update.$set.errorCode, String(code));
  }
});

test("fails recipient-specific errors immediately", () => {
  const result = whatsappFailureUpdate({ code: 131026, httpStatus: 400, message: "undeliverable" }, 1);
  assert.equal(result.outcome, "failed");
  assert.equal(result.decision, "terminal");
  assert.equal(result.update.$set.status, "failed");
  assert.equal(result.update.$inc, undefined);
  // Échec après le dernier essai : pas « terminal » (ne compte pas pour la pause automatique).
  assert.equal(whatsappFailureUpdate({ httpStatus: 503, message: "x" }, 8).decision, "retry");
});

test("spreads sending over the daily limit instead of failing the overflow", () => {
  const now = new Date("2026-12-24T10:00:00.000Z");
  const open = buildWhatsAppClaimFilter(now, { remaining: 3, phones: new Set(["21622345678"]) });
  assert.equal(open.recipientPhone, undefined);
  assert.equal(open.$or[0].status, "pending");

  const capped = buildWhatsAppClaimFilter(now, { remaining: 0, phones: new Set(["21622345678", "21698765432"]) });
  assert.deepEqual(capped.recipientPhone, { $in: ["21622345678", "21698765432"] });

  assert.equal(buildWhatsAppClaimFilter(now, { remaining: 0, phones: new Set() }), null);
});
