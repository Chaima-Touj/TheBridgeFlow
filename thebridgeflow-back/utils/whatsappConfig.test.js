import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateWhatsAppSendDays,
  getWhatsAppConfigWarnings,
  isWhatsAppSendConfigured,
  logWhatsAppConfigWarnings,
  whatsappApiConfig,
  whatsappDailyLimit,
  whatsappRetryDelayMs,
  redactWhatsAppToken,
} from "./whatsappConfig.js";

const COMPLETE_ENV = {
  WA_SEND_ENABLED: "true",
  WA_TOKEN: "secret-token-value",
  WA_PHONE_NUMBER_ID: "123",
  WA_VERIFY_TOKEN: "verify-secret",
  WA_APP_SECRET: "app-secret-value",
};

test("defaults the Graph API version to v27.0", () => {
  assert.equal(whatsappApiConfig({}).apiVersion, "v27.0");
  assert.equal(whatsappApiConfig({ WA_API_VERSION: " " }).apiVersion, "v27.0");
  assert.equal(whatsappApiConfig({ WA_API_VERSION: "v28.0" }).apiVersion, "v28.0");
});

test("only enables sending when explicitly enabled and configured", () => {
  assert.equal(isWhatsAppSendConfigured(COMPLETE_ENV), true);
  assert.equal(isWhatsAppSendConfigured({ ...COMPLETE_ENV, WA_SEND_ENABLED: "TRUE" }), false);
  assert.equal(isWhatsAppSendConfigured({ ...COMPLETE_ENV, WA_TOKEN: "" }), false);
});

test("warns about disabled sending and missing variables without printing any value", () => {
  assert.deepEqual(getWhatsAppConfigWarnings(COMPLETE_ENV), []);

  const warnings = getWhatsAppConfigWarnings({ WA_TOKEN: "secret-token-value", WA_DAILY_LIMIT: "beaucoup" });
  assert.equal(warnings.length, 3);
  assert.match(warnings[0], /WA_SEND_ENABLED/);
  assert.match(warnings[1], /WA_PHONE_NUMBER_ID, WA_VERIFY_TOKEN, WA_APP_SECRET/);
  assert.doesNotMatch(warnings[1], /WA_TOKEN/);
  assert.match(warnings[2], /WA_DAILY_LIMIT/);
  assert.equal(warnings.join(" ").includes("secret-token-value"), false);
});

test("logs warnings at startup and never the secrets themselves", () => {
  const lines = [];
  const logger = { warn: (line) => lines.push(line), log: (line) => lines.push(line) };
  logWhatsAppConfigWarnings({ ...COMPLETE_ENV, WA_SEND_ENABLED: "false" }, logger);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /WA_SEND_ENABLED/);

  lines.length = 0;
  logWhatsAppConfigWarnings(COMPLETE_ENV, logger);
  assert.match(lines[0], /v27\.0/);
  for (const secret of Object.values(COMPLETE_ENV).filter((value) => value !== "true" && value !== "123")) {
    assert.equal(lines.join(" ").includes(secret), false);
  }
});

test("reads the daily recipient limit with a safe default of 250", () => {
  assert.equal(whatsappDailyLimit({}), 250);
  assert.equal(whatsappDailyLimit({ WA_DAILY_LIMIT: "1000" }), 1000);
  assert.equal(whatsappDailyLimit({ WA_DAILY_LIMIT: "0" }), 250);
  assert.equal(whatsappDailyLimit({ WA_DAILY_LIMIT: "-5" }), 250);
  assert.equal(whatsappDailyLimit({ WA_DAILY_LIMIT: "12.5" }), 250);
});

test("backs off exponentially from 15 seconds up to one hour", () => {
  assert.equal(whatsappRetryDelayMs(1), 15_000);
  assert.equal(whatsappRetryDelayMs(2), 30_000);
  assert.equal(whatsappRetryDelayMs(3), 60_000);
  assert.equal(whatsappRetryDelayMs(20), 60 * 60_000);
});

test("estimates over how many days a campaign is spread", () => {
  assert.equal(estimateWhatsAppSendDays({ recipients: 0, dailyLimit: 250 }), 0);
  assert.equal(estimateWhatsAppSendDays({ recipients: 250, dailyLimit: 250 }), 1);
  assert.equal(estimateWhatsAppSendDays({ recipients: 251, dailyLimit: 250 }), 2);
  assert.equal(estimateWhatsAppSendDays({ recipients: 600, dailyLimit: 250 }), 3);
  assert.equal(estimateWhatsAppSendDays({ recipients: 100, dailyLimit: 250, usedInWindow: 200 }), 2);
});

test("masks the WhatsApp token in any error text", () => {
  const env = { WA_TOKEN: "EAAG-fake-token-123" };
  assert.equal(redactWhatsAppToken("Headers.append: \"Bearer EAAG-fake-token-123\" is invalid", env), "Headers.append: \"Bearer [WA_TOKEN]\" is invalid");
  assert.equal(redactWhatsAppToken("no secret here", env), "no secret here");
  // Token avec espaces autour (copié-collé) : la forme nettoyée est masquée aussi.
  assert.equal(redactWhatsAppToken("x EAAG-fake-token-123 y", { WA_TOKEN: " EAAG-fake-token-123\n" }), "x [WA_TOKEN] y");
  assert.equal(redactWhatsAppToken("abc", {}), "abc");
});
