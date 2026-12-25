import assert from "node:assert/strict";
import test from "node:test";
import {
  createStudentUnsubscribeToken,
  isStudentUnsubscribeToken,
  isSubscriberUnsubscribeToken,
  listUnsubscribeHeaders,
  readStudentUnsubscribeToken,
  unsubscribePageUrl,
} from "./emailUnsubscribe.js";
import { createUnsubscribeToken } from "./newsletterToken.js";

const env = { JWT_SECRET: "test-signing-secret", CLIENT_URL: "https://9antra.tn/" };
const userId = "65f1a2b3c4d5e6f708192a3b";

test("signs a student unsubscribe token that only the server can verify", () => {
  const token = createStudentUnsubscribeToken(userId, env);
  assert.equal(token.length, 58);
  assert.equal(isStudentUnsubscribeToken(token), true);
  assert.equal(readStudentUnsubscribeToken(token, env), userId);

  assert.equal(readStudentUnsubscribeToken(token, { JWT_SECRET: "another-secret" }), null);
  const otherUser = createStudentUnsubscribeToken("65f1a2b3c4d5e6f708192a3c", env);
  const forged = `${otherUser.slice(0, 26)}${token.slice(26)}`;
  assert.equal(readStudentUnsubscribeToken(forged, env), null);
  assert.equal(readStudentUnsubscribeToken("s_not-a-token", env), null);
  assert.equal(readStudentUnsubscribeToken(undefined, env), null);
});

test("keeps student and subscriber token formats distinct", () => {
  const subscriberToken = createUnsubscribeToken();
  assert.equal(isSubscriberUnsubscribeToken(subscriberToken), true);
  assert.equal(isStudentUnsubscribeToken(subscriberToken), false);
  const studentToken = createStudentUnsubscribeToken(userId, env);
  assert.equal(isSubscriberUnsubscribeToken(studentToken), false);
});

test("builds the page link and the one-click List-Unsubscribe headers", () => {
  const token = createStudentUnsubscribeToken(userId, env);
  assert.equal(unsubscribePageUrl(token, env), `https://9antra.tn/newsletter/unsubscribe/${token}`);
  assert.deepEqual(listUnsubscribeHeaders(token, env), {
    "List-Unsubscribe": `<https://9antra.tn/api/newsletter/unsubscribe/${token}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });
});

test("refuses to sign without a secret or a valid account id", () => {
  assert.throws(() => createStudentUnsubscribeToken(userId, {}), /JWT_SECRET/);
  assert.throws(() => createStudentUnsubscribeToken("abc", env), TypeError);
});
