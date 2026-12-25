import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import User from "../models/users.model.js";
import { emailTemplates } from "../services/email.service.js";
import {
  buildStudentDeliveryOps,
  buildSubscriberDeliveryOps,
  classifyNewsEmailFailure,
  isOnlyDuplicateKeyError,
  isPossiblyTransmittedEmailFailure,
  newsEmailDailyLimit,
  newsEmailFailureUpdate,
  newsEmailRetryDelayMs,
} from "../services/newsEmail.service.js";
import { redirectToUnsubscribePage, unsubscribeFromNewsletter } from "../controllers/newsletter.controller.js";
import { createStudentUnsubscribeToken } from "../utils/emailUnsubscribe.js";

const newId = () => new mongoose.Types.ObjectId();

function query(result) {
  const chain = {
    select() { return chain; },
    lean() { return chain; },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
  return chain;
}

function call(handler, req = {}) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      headers: {},
      set(name, value) { this.headers[name] = value; return this; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; resolve(this); return this; },
    };
    handler({ params: {}, query: {}, body: {}, ...req }, res, (error) => (error ? reject(error) : resolve(res)));
  });
}

test("queues one e-mail per address, students before subscribers, keyed by (news, email)", () => {
  const newsId = newId();
  const studentId = newId();
  const studentOps = buildStudentDeliveryOps(newsId, [
    { _id: studentId, email: " Amel@Example.TN " },
    { _id: newId(), email: "" },
  ]);
  assert.equal(studentOps.length, 1);
  assert.deepEqual(studentOps[0].updateOne.filter, { news: newsId, email: "amel@example.tn" });
  assert.equal(studentOps[0].updateOne.upsert, true);
  const inserted = studentOps[0].updateOne.update.$setOnInsert;
  assert.equal(inserted.recipientType, "student");
  assert.equal(inserted.user, studentId);
  assert.equal(inserted.status, "pending");
  // $setOnInsert seulement : une seconde mise en file ne réécrit jamais une ligne existante.
  assert.deepEqual(Object.keys(studentOps[0].updateOne.update), ["$setOnInsert"]);

  const subscriberOps = buildSubscriberDeliveryOps(newsId, [
    { _id: newId(), email: "AMEL@example.tn", language: "ar" },
    { _id: newId(), email: "lecteur@example.com", language: "de" },
  ]);
  assert.deepEqual(subscriberOps[0].updateOne.filter, studentOps[0].updateOne.filter);
  assert.equal(subscriberOps[0].updateOne.update.$setOnInsert.language, "ar");
  assert.equal(subscriberOps[1].updateOne.update.$setOnInsert.language, "fr");
  assert.equal(subscriberOps[1].updateOne.update.$setOnInsert.recipientType, "subscriber");
});

test("fails a delivery for good only when the server refuses that address", () => {
  const now = new Date("2026-12-24T10:00:00.000Z");
  const rejected = newsEmailFailureUpdate(
    { error: "Mailbox unavailable", code: "EENVELOPE", responseCode: 550, command: "RCPT TO" }, 1, now,
  );
  assert.equal(rejected.outcome, "failed");
  assert.equal(rejected.update.$set.status, "failed");
  assert.equal(rejected.globalFailure, false);

  const greylisted = newsEmailFailureUpdate(
    { error: "Try later", code: "EENVELOPE", responseCode: 451, command: "RCPT TO" }, 1, now,
  );
  assert.equal(greylisted.outcome, "retry");
  assert.equal(greylisted.globalFailure, false);
  assert.equal(newsEmailFailureUpdate({ code: "EENVELOPE", responseCode: 451, command: "RCPT TO" }, 8, now).outcome, "failed");
});

test("treats sender, content, auth and connection errors as global: the queue waits and the attempt is given back", () => {
  const now = new Date("2026-12-24T10:00:00.000Z");
  for (const failure of [
    { error: "Sender not allowed", code: "EENVELOPE", responseCode: 550, command: "MAIL FROM" },
    { error: "Message rejected", code: "EMESSAGE", responseCode: 554, command: "DATA" },
    { error: "Invalid login", code: "EAUTH", responseCode: 535, command: "AUTH PLAIN" },
    { error: "Connection timeout", code: "ETIMEDOUT" },
    { error: "Invalid sender \"x\"", code: "EENVELOPE", command: "API" },
  ]) {
    const result = newsEmailFailureUpdate(failure, 3, now, { globalWaitMs: 4 * 60_000 });
    assert.equal(result.outcome, "deferred", failure.error);
    assert.equal(result.globalFailure, true, failure.error);
    assert.equal(result.update.$set.status, "pending");
    assert.deepEqual(result.update.$inc, { attempts: -1, smtpDeferrals: 1 });
    // Au moins l'attente globale de la file.
    assert.equal(result.update.$set.nextAttemptAt.getTime(), now.getTime() + 4 * 60_000);
  }
  // Erreur sans code SMTP (base de données…) ou code numérique (MongoDB) :
  // nouvel essai de ce message seulement.
  assert.equal(newsEmailFailureUpdate({ error: "Mongo timeout" }, 1, now).globalFailure, false);
  assert.equal(newsEmailFailureUpdate({ error: "Write conflict", code: 112 }, 1, now).globalFailure, false);
});

test("a delivery deferred many times by global SMTP errors uses its attempts again, so it can never block forever", () => {
  const now = new Date("2026-12-24T10:00:00.000Z");
  const failure = { error: "Invalid login", code: "EAUTH", command: "AUTH PLAIN" };
  // Son propre délai croît avec ses reports : elle ne monopolise pas les essais.
  const sixth = newsEmailFailureUpdate(failure, 1, now, { smtpDeferrals: 5, globalWaitMs: 60_000 });
  assert.equal(sixth.update.$set.nextAttemptAt.getTime(), now.getTime() + 32 * 60_000);
  const capped = newsEmailFailureUpdate(failure, 2, now, { smtpDeferrals: 72 });
  assert.equal(capped.outcome, "retry");
  assert.equal(capped.globalFailure, true);
  assert.equal(capped.update.$inc, undefined);
  assert.equal(newsEmailFailureUpdate(failure, 8, now, { smtpDeferrals: 72 }).outcome, "failed");
});

test("treats a server-wide refusal at RCPT TO (421, sender or relay policy) as global, not as a bad address", () => {
  for (const failure of [
    { error: "Try again later, closing connection", code: "EENVELOPE", responseCode: 421, command: "RCPT TO" },
    { error: "Can't send mail", response: "553 5.7.1 <noreply@9antra.tn>: Sender address rejected: not owned by user", code: "EENVELOPE", responseCode: 553, command: "RCPT TO" },
    { error: "550 5.7.1 Relaying denied", code: "EENVELOPE", responseCode: 550, command: "RCPT TO" },
  ]) {
    assert.equal(classifyNewsEmailFailure(failure), "global", failure.response || failure.error);
  }
  // Adresse inconnue : échec de cette adresse seulement.
  assert.equal(classifyNewsEmailFailure({ error: "550 5.1.1 <x@y.tn>: Recipient address rejected: User unknown", code: "EENVELOPE", responseCode: 550, command: "RCPT TO" }), "permanent");
});

test("a transport error that may come after the content was sent waits globally but uses the attempt (at most 8 sends)", () => {
  const now = new Date("2026-12-24T10:00:00.000Z");
  for (const failure of [
    { error: "Timeout", code: "ETIMEDOUT", command: "CONN" },
    { error: "Connection closed unexpectedly", code: "ECONNECTION", command: "CONN" },
    { error: "read ECONNRESET", code: "ESOCKET", command: "CONN" },
  ]) {
    assert.equal(isPossiblyTransmittedEmailFailure(failure), true, failure.error);
    const result = newsEmailFailureUpdate(failure, 3, now, { globalWaitMs: 10 * 60_000 });
    assert.equal(result.outcome, "retry", failure.error);
    assert.equal(result.globalFailure, true);
    assert.equal(result.update.$inc, undefined);
    assert.equal(result.update.$set.nextAttemptAt.getTime(), now.getTime() + 10 * 60_000);
    assert.equal(newsEmailFailureUpdate(failure, 8, now).outcome, "failed");
  }
  // Avant tout envoi : report sans consommer l'essai.
  for (const failure of [
    { error: "Connection timeout", code: "ETIMEDOUT", command: "CONN" },
    { error: "Greeting never received", code: "ETIMEDOUT", command: "CONN" },
    { error: "connect ECONNREFUSED 1.2.3.4:587", code: "ESOCKET", command: "CONN" },
    { error: "self-signed certificate", code: "ESOCKET", command: "CONN" },
  ]) {
    assert.equal(isPossiblyTransmittedEmailFailure(failure), false, failure.error);
    assert.equal(newsEmailFailureUpdate(failure, 3, now).outcome, "deferred", failure.error);
  }
});

test("fails at once an address that Nodemailer rejects before sending", () => {
  assert.equal(classifyNewsEmailFailure({ error: "Invalid recipient \"a@\"", code: "EENVELOPE", command: "API" }), "permanent");
  assert.equal(classifyNewsEmailFailure({ error: "No recipients defined", code: "EENVELOPE", command: "API" }), "permanent");
  assert.equal(classifyNewsEmailFailure({ error: "Message size larger than allowed 1000", code: "EMESSAGE", command: "MAIL FROM" }), "permanent");
  assert.equal(newsEmailFailureUpdate({ error: "Invalid recipient", code: "EENVELOPE", command: "API" }, 1).outcome, "failed");
});

test("ignores only duplicate-key errors when a notification batch is inserted again", () => {
  assert.equal(isOnlyDuplicateKeyError({ code: 11000, writeErrors: [{ code: 11000 }, { err: { code: 11000 } }] }), true);
  assert.equal(isOnlyDuplicateKeyError({ code: 11000 }), true);
  assert.equal(isOnlyDuplicateKeyError({ code: 11000, writeErrors: [{ code: 11000 }, { code: 121 }] }), false);
  assert.equal(isOnlyDuplicateKeyError(new Error("connection closed")), false);
});

test("backs off from one minute up to one hour", () => {
  assert.equal(newsEmailRetryDelayMs(1), 60_000);
  assert.equal(newsEmailRetryDelayMs(3), 240_000);
  assert.equal(newsEmailRetryDelayMs(12), 60 * 60_000);
});

test("reads the optional daily e-mail cap", () => {
  assert.equal(newsEmailDailyLimit({}), 0);
  assert.equal(newsEmailDailyLimit({ NEWS_EMAIL_DAILY_LIMIT: "250" }), 250);
  assert.equal(newsEmailDailyLimit({ NEWS_EMAIL_DAILY_LIMIT: "-1" }), 0);
});

test("adds a visible unsubscribe link to the student news e-mail", () => {
  const { html } = emailTemplates.newsPublished({
    recipientName: "Amel",
    title: "Nouvelle formation",
    excerpt: "Résumé",
    url: "https://9antra.tn/blog/1",
    unsubscribeUrl: "https://9antra.tn/newsletter/unsubscribe/s_token",
  });
  assert.match(html, /https:\/\/9antra\.tn\/newsletter\/unsubscribe\/s_token/);
  assert.match(html, /Se désabonner/);
  assert.match(html, /reçoit les nouvelles actualités/);
  assert.doesNotMatch(html, /abonné à la newsletter/);
});

test("a signed student link turns off news e-mails for that account only", async (t) => {
  process.env.JWT_SECRET ||= "test-signing-secret";
  const userId = newId();
  const token = createStudentUnsubscribeToken(userId);
  let update;
  t.mock.method(User, "findOneAndUpdate", (filter, change) => {
    update = { filter, change };
    return query({ _id: userId });
  });

  const res = await call(unsubscribeFromNewsletter, { params: { token }, body: { "List-Unsubscribe": "One-Click" } });
  assert.equal(res.body.unsubscribed, true);
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.equal(String(update.filter._id), String(userId));
  assert.equal(update.filter.role, "étudiant");
  assert.equal(update.change.$set.newsEmailOptOut, true);
  assert.ok(update.change.$set.newsEmailOptOutAt instanceof Date);
});

test("a forged student link changes nothing", async (t) => {
  process.env.JWT_SECRET ||= "test-signing-secret";
  const token = createStudentUnsubscribeToken(newId());
  const forged = `${token.slice(0, -4)}AAAA` === token ? `${token.slice(0, -4)}BBBB` : `${token.slice(0, -4)}AAAA`;
  const spy = t.mock.method(User, "findOneAndUpdate", () => query(null));
  const res = await call(unsubscribeFromNewsletter, { params: { token: forged } });
  assert.equal(res.body.unsubscribed, false);
  assert.equal(spy.mock.callCount(), 0);
});

test("a GET on the List-Unsubscribe URL redirects to the confirmation page without unsubscribing", async (t) => {
  process.env.JWT_SECRET ||= "test-signing-secret";
  const token = createStudentUnsubscribeToken(newId());
  const spy = t.mock.method(User, "findOneAndUpdate", () => query(null));
  const res = { headers: {}, set(name, value) { this.headers[name] = value; return this; } };
  let redirect;
  res.redirect = (status, url) => { redirect = { status, url }; return res; };
  redirectToUnsubscribePage({ params: { token } }, res);
  assert.equal(redirect.status, 302);
  assert.match(redirect.url, new RegExp(`/newsletter/unsubscribe/${token}$`));
  assert.equal(spy.mock.callCount(), 0);

  let status;
  let body;
  const bad = { set() { return bad; }, status(code) { status = code; return bad; }, json(value) { body = value; return bad; } };
  redirectToUnsubscribePage({ params: { token: "abc" } }, bad);
  assert.equal(status, 404);
  assert.equal(JSON.stringify(body).includes("abc"), false);
});
