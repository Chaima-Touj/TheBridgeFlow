import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyWhatsAppError,
  isServiceWideWhatsAppError,
  isWhatsAppFailureSafeToResend,
  parseWhatsAppApiError,
  safeToResendWhatsAppFilter,
  whatsappErrorKey,
} from "./whatsappErrors.js";

test("extracts code, subcode, message, details and fbtrace_id from a Graph error", () => {
  const parsed = parseWhatsAppApiError({
    error: {
      message: "(#131056) (Business Account, Consumer Account) pair rate limit hit",
      type: "OAuthException",
      code: 131056,
      error_subcode: 2494055,
      error_data: { messaging_product: "whatsapp", details: "Too many messages sent to this user" },
      fbtrace_id: "AbCdEf123",
    },
  }, 400);
  assert.deepEqual(parsed, {
    httpStatus: 400,
    code: 131056,
    subcode: 2494055,
    type: "OAuthException",
    message: "(#131056) (Business Account, Consumer Account) pair rate limit hit",
    details: "Too many messages sent to this user",
    fbtraceId: "AbCdEf123",
  });
});

test("tolerates empty or malformed error bodies", () => {
  assert.deepEqual(parseWhatsAppApiError(null, 502), {
    httpStatus: 502, code: null, subcode: null, type: "", message: "", details: "", fbtraceId: "",
  });
  assert.equal(parseWhatsAppApiError({ error: { code: "abc" } }, 400).code, null);
});

test("retries temporary and per-recipient failures even when Graph answers HTTP 400", () => {
  for (const code of [131056, 131000, 131016, 1, 2, 133004]) {
    assert.equal(classifyWhatsAppError({ code, httpStatus: 400 }), "retry", String(code));
  }
  assert.equal(classifyWhatsAppError({ httpStatus: 503 }), "retry");
  assert.equal(classifyWhatsAppError({ httpStatus: 500 }), "retry");
  // Passerelle 502 / 504 avec une vraie réponse de Graph : nouvel essai.
  assert.equal(classifyWhatsAppError({ code: 999, httpStatus: 504 }), "retry");
  // Connexion jamais établie : rien n'est parti.
  for (const localCode of ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "CERT_HAS_EXPIRED"]) {
    assert.equal(classifyWhatsAppError({ localCode }), "retry", localCode);
  }
});

test("marks as uncertain, never resent, a send that may have reached Meta", () => {
  for (const localCode of ["TIMEOUT", "ECONNRESET", "UND_ERR_SOCKET", "EPIPE", ""]) {
    assert.equal(classifyWhatsAppError({ localCode }), "uncertain", localCode);
  }
  assert.equal(classifyWhatsAppError({}), "uncertain");
  assert.equal(classifyWhatsAppError({ httpStatus: 502 }), "uncertain");
  assert.equal(classifyWhatsAppError({ httpStatus: 504 }), "uncertain");
});

test("pauses when the request cannot even be built (REQUEST_INVALID)", () => {
  assert.equal(classifyWhatsAppError({ localCode: "REQUEST_INVALID" }), "pause");
});

test("slows the whole queue down on account and app rate limits", () => {
  for (const code of [130429, 131048, 4, 80007, 131057]) {
    assert.equal(classifyWhatsAppError({ code, httpStatus: 400 }), "throttle", String(code));
  }
  assert.equal(classifyWhatsAppError({ httpStatus: 429 }), "throttle");
  // HTTP 429 avec un code Graph générique (17, 32, 613) : toute la file attend.
  for (const code of [17, 32, 613]) {
    assert.equal(classifyWhatsAppError({ code, httpStatus: 429 }), "throttle", String(code));
  }
  // Limite par destinataire : seulement ce message.
  assert.equal(classifyWhatsAppError({ code: 131056, httpStatus: 429 }), "retry");
});

test("tells service-wide outages apart from per-recipient retries", () => {
  assert.equal(isServiceWideWhatsAppError({ code: 131000 }), true);
  assert.equal(isServiceWideWhatsAppError({ httpStatus: 502 }), true);
  assert.equal(isServiceWideWhatsAppError({}), true);
  assert.equal(isServiceWideWhatsAppError({ code: 131056, httpStatus: 400 }), false);
  // Toute erreur 5xx ralentit la file, même avec un code Graph non répertorié.
  assert.equal(isServiceWideWhatsAppError({ code: 999999, httpStatus: 500 }), true);
  assert.equal(isServiceWideWhatsAppError({ code: 131056, httpStatus: 503 }), true);
});

test("only resends by hand the failures Meta certainly did not accept", () => {
  for (const key of ["131026", "190", "400", "HTTP_500", "HTTP_503", "HTTP_429", "WHATSAPP_SENDING_DISABLED", "WHATSAPP_NOT_CONFIGURED", "REQUEST_INVALID", "LEASE_EXPIRED", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "CERT_HAS_EXPIRED"]) {
    assert.equal(isWhatsAppFailureSafeToResend(key), true, key);
  }
  // Peut-être reçus : délai dépassé, connexion coupée pendant l'appel, envoi
  // interrompu, réponse sans identifiant, erreur inconnue.
  for (const key of ["TIMEOUT", "ECONNRESET", "UND_ERR_SOCKET", "SEND_INTERRUPTED", "WHATSAPP_MESSAGE_ID_MISSING", "NETWORK_ERROR", "HTTP_200", "HTTP_502", "HTTP_504", "", undefined]) {
    assert.equal(isWhatsAppFailureSafeToResend(key), false, String(key));
  }
  const [byGraphCode, byLocalCode] = safeToResendWhatsAppFilter().$or;
  assert.equal(byGraphCode.errorCode.test("131026"), true);
  assert.equal(byGraphCode.errorCode.test("TIMEOUT"), false);
  assert.equal(byLocalCode.errorCode.$in.includes("LEASE_EXPIRED"), true);
  assert.equal(byLocalCode.errorCode.$in.includes("SEND_INTERRUPTED"), false);
});

test("pauses the whole queue on token, permission, template and payment errors", () => {
  for (const code of [190, 10, 200, 3, 132000, 132001, 131042, 131005, 132015, 132016, 133010, 130497, 131008, 131037]) {
    assert.equal(classifyWhatsAppError({ code, httpStatus: 400 }), "pause", String(code));
  }
  // Mauvais WA_PHONE_NUMBER_ID : code 100, sous-code 33.
  assert.equal(classifyWhatsAppError({ code: 100, subcode: 33, httpStatus: 400 }), "pause");
  assert.equal(classifyWhatsAppError({ code: 190, httpStatus: 401 }), "pause");
  assert.equal(classifyWhatsAppError({ localCode: "WHATSAPP_NOT_CONFIGURED" }), "pause");
});

test("fails only the message for recipient-specific errors", () => {
  for (const code of [131026, 131049, 131047, 100, 131009]) {
    assert.equal(classifyWhatsAppError({ code, httpStatus: 400 }), "terminal", String(code));
  }
  assert.equal(classifyWhatsAppError({ httpStatus: 400 }), "terminal");
});

test("builds a short error key for storage", () => {
  assert.equal(whatsappErrorKey({ code: 131026 }), "131026");
  assert.equal(whatsappErrorKey({ localCode: "WHATSAPP_MESSAGE_ID_MISSING" }), "WHATSAPP_MESSAGE_ID_MISSING");
  assert.equal(whatsappErrorKey({ httpStatus: 502 }), "HTTP_502");
  assert.equal(whatsappErrorKey({}), "NETWORK_ERROR");
});
