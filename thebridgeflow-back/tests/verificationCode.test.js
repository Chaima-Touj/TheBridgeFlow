import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_VERIFY_CODE_ATTEMPTS, TOO_MANY_VERIFY_ATTEMPTS_MESSAGE, generateVerificationCode, isVerifyAttemptLimitReached,
} from "../utils/verificationCode.js";
import User from "../models/users.model.js";

test("verification codes are 6-digit strings in [100000, 999999]", () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i += 1) {
    const code = generateVerificationCode();
    assert.match(code, /^\d{6}$/);
    assert.ok(Number(code) >= 100000 && Number(code) <= 999999);
    seen.add(code);
  }
  // Générateur aléatoire : quasiment aucun doublon sur 2000 tirages.
  assert.ok(seen.size > 1900);
});

test("the attempt limit is reached at 5 wrong codes", () => {
  assert.equal(MAX_VERIFY_CODE_ATTEMPTS, 5);
  assert.equal(isVerifyAttemptLimitReached(undefined), false);
  assert.equal(isVerifyAttemptLimitReached(0), false);
  assert.equal(isVerifyAttemptLimitReached(4), false);
  assert.equal(isVerifyAttemptLimitReached(5), true);
  assert.equal(isVerifyAttemptLimitReached(6), true);
  assert.match(TOO_MANY_VERIFY_ATTEMPTS_MESSAGE, /nouveau code/);
});

test("the attempt counter is private on the User model", () => {
  const path = User.schema.path("verifyCodeAttempts");
  assert.ok(path);
  assert.equal(path.options.select, false);
  const user = new User({ name: "Amel", email: "amel@example.com", password: "Secret#123", verifyCodeAttempts: 3 });
  assert.equal("verifyCodeAttempts" in user.toJSON(), false);
});
