import test from "node:test";
import assert from "node:assert/strict";
import { baseLanguage, intlLocale, formatLocalDate, formatLocalTime } from "./dateLocale.js";

test("langue d'interface → locale Intl", () => {
  assert.equal(intlLocale("fr"), "fr-FR");
  assert.equal(intlLocale("en-US"), "en-GB");
  assert.equal(intlLocale("ar"), "ar-TN");
  assert.equal(intlLocale(undefined), "fr-FR");
  assert.equal(baseLanguage("de"), "fr");
});

test("dates : mois dans la langue, chiffres latins en arabe", () => {
  const value = "2026-03-15T10:00:00Z";
  const options = { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };
  assert.match(formatLocalDate(value, "fr", options), /15 mars 2026/);
  assert.match(formatLocalDate(value, "en", options), /15 March 2026/);
  const ar = formatLocalDate(value, "ar", options);
  assert.match(ar, /15/);
  assert.match(ar, /2026/);
  assert.doesNotMatch(ar, /[٠-٩]/);
});

test("heures sur 24 h et valeurs absentes", () => {
  const value = "2026-03-15T21:05:00Z";
  assert.equal(formatLocalTime(value, "en", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }), "21:05");
  assert.doesNotMatch(formatLocalTime(value, "ar", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }), /[٠-٩]/);
  assert.equal(formatLocalDate(null, "fr"), "");
  assert.equal(formatLocalDate("pas une date", "fr"), "");
  assert.equal(formatLocalTime("", "fr"), "");
});
