import test from "node:test";
import assert from "node:assert/strict";
import {
  TRACK_FIELD_MAX_LENGTH, TRACKED_PATH_REDACTIONS, isValidTrackLabel, isValidTrackedPath, redactTrackedPath,
} from "../utils/trackingPath.js";
import PageVisit from "../models/pageVisit.model.js";
import { redactStoredPageVisitPaths } from "../services/pageVisitRedaction.service.js";

test("reset, unsubscribe and verify-email paths are redacted", () => {
  assert.equal(redactTrackedPath("/reset-password/3f9a0c1b2d"), "/reset-password/:token");
  assert.equal(redactTrackedPath("/reset-password/abc/extra"), "/reset-password/:token");
  assert.equal(redactTrackedPath("/Reset-Password/ABC"), "/reset-password/:token");
  // Variantes qu'un ancien client peut envoyer : slashs doublés, URL encodée.
  assert.equal(redactTrackedPath("//reset-password/abc"), "/reset-password/:token");
  assert.equal(redactTrackedPath("/reset%2Dpassword/abc"), "/reset-password/:token");
  assert.equal(redactTrackedPath("/verify-email/amel%40example.com"), "/verify-email/:email");
  assert.equal(redactTrackedPath("/bad%E0%A4%A"), "/bad%E0%A4%A");
  assert.equal(redactTrackedPath("/newsletter/unsubscribe/eyJhbGciOi.payload"), "/newsletter/unsubscribe/:token");
  assert.equal(redactTrackedPath("/verify-email/amel%40example.com"), "/verify-email/:email");
  assert.equal(redactTrackedPath("/verify-email/amel@example.com"), "/verify-email/:email");
  assert.equal(redactTrackedPath("/reset-password/line\nbreak"), "/reset-password/:token");
});

test("redaction is idempotent and leaves other paths untouched", () => {
  for (const redacted of ["/reset-password/:token", "/newsletter/unsubscribe/:token", "/verify-email/:email"]) {
    assert.equal(redactTrackedPath(redacted), redacted);
  }
  for (const path of ["/", "/offers/6650f0f0f0f0f0f0f0f0f0f1", "/verify-email", "/reset-password", "/reset-password/", "/blog/reset-password/x", "/newsletter"]) {
    assert.equal(redactTrackedPath(path), path);
  }
});

test("tracked path must start with / and stay within 200 characters", () => {
  assert.equal(TRACK_FIELD_MAX_LENGTH, 200);
  assert.equal(isValidTrackedPath("/"), true);
  assert.equal(isValidTrackedPath(`/${"a".repeat(199)}`), true);
  assert.equal(isValidTrackedPath(`/${"a".repeat(200)}`), false);
  assert.equal(isValidTrackedPath("offers"), false);
  assert.equal(isValidTrackedPath("https://evil.test/"), false);
  assert.equal(isValidTrackedPath(""), false);
  assert.equal(isValidTrackedPath(["/"]), false);
  assert.equal(isValidTrackedPath({ $gt: "" }), false);
});

test("video labels are non-empty strings of 200 characters max", () => {
  assert.equal(isValidTrackLabel("hero-promo"), true);
  assert.equal(isValidTrackLabel("x".repeat(200)), true);
  assert.equal(isValidTrackLabel("x".repeat(201)), false);
  assert.equal(isValidTrackLabel(""), false);
  assert.equal(isValidTrackLabel(12), false);
});

test("PageVisit schema bounds the path and indexes timestamp", async () => {
  await assert.rejects(
    new PageVisit({ path: `/${"a".repeat(200)}` }).validate(),
    (error) => error.errors?.path?.kind === "maxlength",
  );
  await new PageVisit({ path: "/offers" }).validate();
  const indexes = PageVisit.schema.indexes().map(([fields]) => fields);
  assert.ok(indexes.some((fields) => fields.timestamp === -1));
  assert.ok(indexes.some((fields) => fields.path === 1));
});

test("startup cleanup rewrites stored secrets and excludes already redacted paths", async () => {
  const calls = [];
  const original = PageVisit.updateMany;
  PageVisit.updateMany = async (filter, update) => {
    calls.push({ filter, update });
    return { modifiedCount: calls.length === 1 ? 2 : 0 };
  };
  try {
    const report = await redactStoredPageVisitPaths();
    assert.equal(report.total, 2);
    assert.equal(report["/reset-password/:token"], 2);
    assert.equal(calls.length, TRACKED_PATH_REDACTIONS.length);
    for (const [index, { pattern, replacement }] of TRACKED_PATH_REDACTIONS.entries()) {
      assert.deepEqual(calls[index].filter, { path: { $regex: pattern, $ne: replacement } });
      assert.deepEqual(calls[index].update, { $set: { path: replacement } });
    }
  } finally {
    PageVisit.updateMany = original;
  }
});
