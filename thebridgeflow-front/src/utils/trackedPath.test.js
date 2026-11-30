import test from "node:test";
import assert from "node:assert/strict";
import { redactTrackedPath, trackedPageLocation } from "./trackedPath.js";

test("secret segments are replaced by the parameter name", () => {
  assert.equal(redactTrackedPath("/reset-password/3f9a1c0de27b"), "/reset-password/:token");
  assert.equal(redactTrackedPath("/newsletter/unsubscribe/a1b2c3d4"), "/newsletter/unsubscribe/:token");
  assert.equal(redactTrackedPath("/verify-email/etudiant@example.com"), "/verify-email/:email");
});

test("router-equivalent variants are redacted too", () => {
  // Slash final, casse différente, slashs doublés, segment encodé, segment en trop
  assert.equal(redactTrackedPath("/reset-password/abc/"), "/reset-password/:token");
  assert.equal(redactTrackedPath("/Reset-Password/abc"), "/reset-password/:token");
  assert.equal(redactTrackedPath("//newsletter//unsubscribe/abc"), "/newsletter/unsubscribe/:token");
  assert.equal(redactTrackedPath("/verify-email/etudiant%40example.com"), "/verify-email/:email");
  assert.equal(redactTrackedPath("/reset%2Dpassword/abc"), "/reset-password/:token");
  assert.equal(redactTrackedPath("/reset-password/abc/extra"), "/reset-password/:token");
});

test("malformed encoding does not throw and is still redacted", () => {
  assert.equal(redactTrackedPath("/reset-password/%E0%A4%A"), "/reset-password/:token");
});

test("other paths are kept as is", () => {
  assert.equal(redactTrackedPath("/"), "/");
  assert.equal(redactTrackedPath("/verify-email"), "/verify-email");
  assert.equal(redactTrackedPath("/verify-email/"), "/verify-email/");
  assert.equal(redactTrackedPath("/reset-password"), "/reset-password");
  assert.equal(redactTrackedPath("/reset-passwordx/abc"), "/reset-passwordx/abc");
  assert.equal(redactTrackedPath("/events/665f1c2b9a/session"), "/events/665f1c2b9a/session");
  assert.equal(redactTrackedPath("/Formations/React"), "/Formations/React");
  assert.equal(redactTrackedPath("/newsletter"), "/newsletter");
});

test("invalid input falls back to the root path", () => {
  assert.equal(redactTrackedPath(undefined), "/");
  assert.equal(redactTrackedPath(""), "/");
  assert.equal(redactTrackedPath(42), "/");
});

test("GA4 page location uses the redacted path and keeps the query string", () => {
  assert.equal(
    trackedPageLocation("https://9antra.tn", "/reset-password/abc", "?utm_source=mail"),
    "https://9antra.tn/reset-password/:token?utm_source=mail"
  );
  assert.equal(trackedPageLocation("https://9antra.tn", "/offers"), "https://9antra.tn/offers");
  assert.equal(trackedPageLocation(undefined, "/offers", undefined), "/offers");
});
