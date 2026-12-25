import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import User from "../models/users.model.js";
import WhatsAppConsentEvent from "../models/whatsappConsentEvent.model.js";
import WhatsAppIncoming from "../models/whatsappIncoming.model.js";
import WhatsAppMessage from "../models/whatsappMessage.model.js";
import {
  OPT_OUT_CONFIRMATION_WINDOW_MS,
  expirePendingWhatsAppOptOuts,
  getWhatsAppStudentConsent,
  handleWhatsAppConsentReply,
  handleWhatsAppReplyStatus,
  resubscribeWhatsAppStudentByAdmin,
} from "../services/whatsappConsent.service.js";
import { resubscribeWhatsAppStudent } from "../controllers/whatsapp.controller.js";
import { WHATSAPP_CONSENT_MESSAGES } from "../utils/whatsappPayload.js";

/* Base en mémoire minimale : juste les filtres et mises à jour qu'utilise le
   service (égalité, null, $ne, $lte, $lt, $in, $or, RegExp, $set). */

const newId = () => new mongoose.Types.ObjectId();
const PHONE = "21622345678";

function same(a, b) {
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (a instanceof mongoose.Types.ObjectId || b instanceof mongoose.Types.ObjectId) return String(a) === String(b);
  return (a ?? null) === (b ?? null);
}

function matches(doc, filter = {}) {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "$or") return condition.some((part) => matches(doc, part));
    const value = doc[key];
    if (condition instanceof RegExp) return condition.test(String(value ?? ""));
    if (condition && typeof condition === "object" && !(condition instanceof Date) && !(condition instanceof mongoose.Types.ObjectId)) {
      return Object.entries(condition).every(([operator, argument]) => {
        if (operator === "$ne") return !same(value, argument);
        if (operator === "$lte") return value != null && value <= argument;
        if (operator === "$lt") return value != null && value < argument;
        if (operator === "$gt") return value != null && value > argument;
        if (operator === "$in") return argument.some((item) => same(value, item));
        throw new Error(`Opérateur non pris en charge : ${operator}`);
      });
    }
    return same(value, condition);
  });
}

function chain(produce) {
  const state = { limit: Infinity };
  const query = {
    select() { return query; },
    lean() { return query; },
    sort() { return query; },
    limit(count) { state.limit = count; return query; },
    then(resolve, reject) {
      return Promise.resolve().then(() => produce(state)).then(resolve, reject);
    },
  };
  return query;
}

function applyUpdate(doc, update) {
  Object.assign(doc, update.$set || {});
}

function fakeModel(t, model, docs) {
  t.mock.method(model, "find", (filter) => chain((state) => docs.filter((doc) => matches(doc, filter)).slice(0, state.limit).map((doc) => ({ ...doc }))));
  t.mock.method(model, "findOne", (filter) => chain(() => {
    const doc = docs.find((item) => matches(item, filter));
    return doc ? { ...doc } : null;
  }));
  t.mock.method(model, "findOneAndUpdate", (filter, update) => chain(() => {
    const doc = docs.find((item) => matches(item, filter));
    if (!doc) return null;
    applyUpdate(doc, update);
    return { ...doc };
  }));
  t.mock.method(model, "updateOne", async (filter, update) => {
    const doc = docs.find((item) => matches(item, filter));
    if (doc) applyUpdate(doc, update);
    return { matchedCount: doc ? 1 : 0 };
  });
  return docs;
}

function setup(t, students) {
  const db = {
    users: fakeModel(t, User, students),
    incoming: fakeModel(t, WhatsAppIncoming, []),
    messages: [],
    events: [],
  };
  t.mock.method(WhatsAppMessage, "updateMany", async (filter, update) => {
    const hits = db.messages.filter((doc) => matches(doc, filter));
    for (const doc of hits) applyUpdate(doc, update);
    return { modifiedCount: hits.length };
  });
  t.mock.method(WhatsAppConsentEvent, "create", async (event) => {
    const duplicate = event.incomingWamid && db.events.some((item) => item.incomingWamid === event.incomingWamid
      && item.action === event.action && same(item.student, event.student));
    if (duplicate) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
    const stored = { _id: newId(), createdAt: new Date(), ...event };
    db.events.push(stored);
    return stored;
  });
  t.mock.method(WhatsAppConsentEvent, "find", (filter) => chain(() => db.events
    .filter((event) => same(event.student, filter.student))
    .slice()
    .reverse()));
  return db;
}

function subscribedStudent(fields = {}) {
  return {
    _id: newId(),
    role: "étudiant",
    name: "Amel Ben Salah",
    email: "amel@example.tn",
    phone: "+216 22 345 678",
    whatsappOptIn: true,
    whatsappOptInAt: new Date("2026-01-01T00:00:00Z"),
    whatsappOptOutAt: null,
    whatsappOptOutPendingAt: null,
    whatsappOptOutPendingSource: "",
    whatsappOptOutPendingWamid: "",
    ...fields,
  };
}

// Message reçu, déjà enregistré par le webhook (comme recordIncoming).
function incoming(db, wamid, consentReply, fields = {}) {
  const message = {
    wamid,
    phone: PHONE,
    consentReply,
    messageType: "button",
    receivedAt: new Date("2026-12-24T10:00:00Z"),
    ...fields,
  };
  db.incoming.push({ wamid, phone: PHONE, consentReply, replySentAt: null, receivedAt: message.receivedAt });
  return message;
}

function fakeSenders({ fail = false } = {}) {
  const sent = [];
  let counter = 0;
  return {
    sent,
    sendText: async (phone, body) => {
      if (fail) throw Object.assign(new Error("send failed"), { code: "WHATSAPP_SENDING_DISABLED" });
      sent.push({ kind: "text", phone, body });
      counter += 1;
      return `wamid.reply-${counter}`;
    },
    sendOptOutConfirmation: async (phone) => {
      if (fail) throw Object.assign(new Error("send failed"), { code: "WHATSAPP_SENDING_DISABLED" });
      sent.push({ kind: "confirmation", phone });
      counter += 1;
      return `wamid.reply-${counter}`;
    },
  };
}

const NOW = new Date("2026-12-24T10:00:05Z");

test("a STOP does not unsubscribe at once: the request waits and the Yes / No question is sent once", async (t) => {
  const student = subscribedStudent();
  const db = setup(t, [student]);
  const senders = fakeSenders();
  const stop = incoming(db, "wamid.stop-1", "opt_out");

  assert.deepEqual(await handleWhatsAppConsentReply(stop, senders, NOW), { outcome: "pending" });
  assert.equal(student.whatsappOptIn, true);
  assert.deepEqual(student.whatsappOptOutPendingAt, stop.receivedAt);
  assert.equal(student.whatsappOptOutPendingSource, "whatsapp_button");
  assert.deepEqual(senders.sent, [{ kind: "confirmation", phone: PHONE }]);
  assert.equal(db.incoming[0].replyWamid, "wamid.reply-1");
  assert.deepEqual(db.events.map((event) => [event.action, event.source]), [["opt_out_requested", "whatsapp_button"]]);

  // Webhook rejoué : pas de seconde question, pas de second événement.
  assert.deepEqual(await handleWhatsAppConsentReply(stop, senders, NOW), { outcome: "duplicate" });
  assert.equal(senders.sent.length, 1);
  assert.equal(db.events.length, 1);
});

test("Yes unsubscribes with a short confirmation; replaying the webhook changes nothing", async (t) => {
  const student = subscribedStudent();
  const db = setup(t, [student]);
  const senders = fakeSenders();
  await handleWhatsAppConsentReply(incoming(db, "wamid.stop-1", "opt_out"), senders, NOW);

  const yes = incoming(db, "wamid.yes-1", "confirm_yes");
  assert.deepEqual(await handleWhatsAppConsentReply(yes, senders, NOW), { outcome: "opted_out" });
  assert.equal(student.whatsappOptIn, false);
  assert.deepEqual(student.whatsappOptOutAt, NOW);
  assert.equal(student.whatsappOptOutPendingAt, null);
  assert.deepEqual(senders.sent.at(-1), { kind: "text", phone: PHONE, body: WHATSAPP_CONSENT_MESSAGES.stopped });
  assert.deepEqual(db.events.map((event) => [event.action, event.source]), [
    ["opt_out_requested", "whatsapp_button"],
    ["opt_out", "whatsapp_yes"],
  ]);

  await handleWhatsAppConsentReply(yes, senders, NOW);
  assert.equal(senders.sent.length, 2);
  assert.equal(db.events.length, 2);
});

test("No keeps the student subscribed with a short message", async (t) => {
  const student = subscribedStudent();
  const db = setup(t, [student]);
  const senders = fakeSenders();
  await handleWhatsAppConsentReply(incoming(db, "wamid.stop-1", "opt_out"), senders, NOW);

  assert.deepEqual(await handleWhatsAppConsentReply(incoming(db, "wamid.no-1", "confirm_no"), senders, NOW), { outcome: "kept" });
  assert.equal(student.whatsappOptIn, true);
  assert.equal(student.whatsappOptOutPendingAt, null);
  assert.equal(student.whatsappOptOutAt, null);
  assert.deepEqual(senders.sent.at(-1), { kind: "text", phone: PHONE, body: WHATSAPP_CONSENT_MESSAGES.continued });
  assert.deepEqual(db.events.map((event) => event.action), ["opt_out_requested", "opt_out_cancelled"]);
  assert.equal(db.events[1].source, "whatsapp_no");
});

test("typed OUI / NON count only while a request is waiting; a second STOP confirms it", async (t) => {
  const student = subscribedStudent();
  const db = setup(t, [student]);
  const senders = fakeSenders();

  // Sans demande en attente, « oui » ne désinscrit personne.
  assert.deepEqual(await handleWhatsAppConsentReply(incoming(db, "wamid.oui-0", "yes_word", { messageType: "text" }), senders, NOW), { outcome: "ignored" });
  assert.equal(student.whatsappOptIn, true);

  await handleWhatsAppConsentReply(incoming(db, "wamid.stop-1", "opt_out", { messageType: "text" }), senders, NOW);
  assert.equal(student.whatsappOptOutPendingSource, "whatsapp_text");
  assert.deepEqual(await handleWhatsAppConsentReply(incoming(db, "wamid.stop-2", "opt_out", { messageType: "text" }), senders, NOW), { outcome: "opted_out" });
  assert.equal(student.whatsappOptIn, false);
  assert.deepEqual(db.events.map((event) => [event.action, event.source]), [
    ["opt_out_requested", "whatsapp_text"],
    ["opt_out", "whatsapp_text"],
  ]);
});

test("if the question cannot be sent, the student is unsubscribed at once", async (t) => {
  const student = subscribedStudent();
  const db = setup(t, [student]);
  assert.deepEqual(
    await handleWhatsAppConsentReply(incoming(db, "wamid.stop-1", "opt_out"), fakeSenders({ fail: true }), NOW),
    { outcome: "opted_out" },
  );
  assert.equal(student.whatsappOptIn, false);
  assert.equal(student.whatsappOptOutPendingAt, null);
  assert.deepEqual(db.events.map((event) => [event.action, event.source]), [
    ["opt_out_requested", "whatsapp_button"],
    ["opt_out", "confirmation_failed"],
  ]);
});

test("a question that Meta later reports as failed unsubscribes the waiting student", async (t) => {
  const student = subscribedStudent();
  const db = setup(t, [student]);
  await handleWhatsAppConsentReply(incoming(db, "wamid.stop-1", "opt_out"), fakeSenders(), NOW);

  assert.equal(await handleWhatsAppReplyStatus({ wamid: "wamid.reply-1", status: "delivered" }, NOW), true);
  assert.equal(student.whatsappOptIn, true);
  assert.equal(await handleWhatsAppReplyStatus({ wamid: "wamid.reply-1", status: "failed", errorCode: "131047" }, NOW), true);
  assert.equal(student.whatsappOptIn, false);
  assert.equal(db.events.at(-1).source, "confirmation_failed");
  // wamid inconnu : pas une réponse de session.
  assert.equal(await handleWhatsAppReplyStatus({ wamid: "wamid.other", status: "sent" }, NOW), false);
});

test("without an answer within 24 h the request is applied (timeout)", async (t) => {
  const waiting = subscribedStudent({ whatsappOptOutPendingAt: new Date(NOW.getTime() - OPT_OUT_CONFIRMATION_WINDOW_MS - 60_000) });
  const recent = subscribedStudent({ phone: "21655111222", whatsappOptOutPendingAt: new Date(NOW.getTime() - 60_000) });
  const db = setup(t, [waiting, recent]);

  assert.equal(await expirePendingWhatsAppOptOuts(NOW), 1);
  assert.equal(waiting.whatsappOptIn, false);
  assert.deepEqual(waiting.whatsappOptOutAt, NOW);
  assert.equal(waiting.whatsappOptOutPendingAt, null);
  assert.equal(recent.whatsappOptIn, true);
  assert.notEqual(recent.whatsappOptOutPendingAt, null);
  assert.deepEqual(db.events.map((event) => [event.action, event.source]), [["opt_out", "timeout"]]);
});

test("a No that arrives after the 24 h keeps the stop and says so, without resubscribing", async (t) => {
  const student = subscribedStudent({ whatsappOptIn: false, whatsappOptOutAt: new Date("2026-12-23T09:00:00Z") });
  const db = setup(t, [student]);
  const senders = fakeSenders();
  assert.deepEqual(await handleWhatsAppConsentReply(incoming(db, "wamid.no-late", "confirm_no"), senders, NOW), { outcome: "already_unsubscribed" });
  assert.equal(student.whatsappOptIn, false);
  assert.deepEqual(senders.sent, [{ kind: "text", phone: PHONE, body: WHATSAPP_CONSENT_MESSAGES.alreadyStopped }]);
});

test("an admin resubscribes a student only on request, and the admin and date are recorded", async (t) => {
  const student = subscribedStudent({ whatsappOptIn: false, whatsappOptOutAt: new Date("2026-12-20T09:00:00Z") });
  const db = setup(t, [student]);
  const admin = { _id: newId(), name: "Sarra Admin", email: "sarra@9antra.tn" };

  // Sans la confirmation « l'étudiant l'a demandé » : refus.
  await assert.rejects(
    () => new Promise((resolve, reject) => resubscribeWhatsAppStudent(
      { params: { id: String(student._id) }, body: {}, user: admin },
      { status() { return this; }, json: resolve },
      (error) => (error ? reject(error) : resolve()),
    )),
    (error) => error.statusCode === 400,
  );
  assert.equal(student.whatsappOptIn, false);

  const result = await resubscribeWhatsAppStudentByAdmin(student._id, admin);
  assert.equal(student.whatsappOptIn, true);
  assert.equal(student.whatsappOptOutAt, null);
  assert.equal(result.student.status, "subscribed");
  assert.equal(db.events.length, 1);
  assert.equal(db.events[0].action, "resubscribed");
  assert.equal(db.events[0].source, "admin");
  assert.equal(String(db.events[0].admin), String(admin._id));
  assert.equal(db.events[0].adminName, "Sarra Admin");
  assert.equal(result.history[0].adminName, "Sarra Admin");

  await assert.rejects(() => resubscribeWhatsAppStudentByAdmin(student._id, admin), (error) => error.statusCode === 409);
});

test("resubscribing a waiting student cancels the request and keeps the original consent date", async (t) => {
  const optInAt = new Date("2026-01-01T00:00:00Z");
  const student = subscribedStudent({ whatsappOptInAt: optInAt, whatsappOptOutPendingAt: new Date("2026-12-24T09:00:00Z") });
  setup(t, [student]);
  const result = await resubscribeWhatsAppStudentByAdmin(student._id, { _id: newId(), name: "Admin" });
  assert.equal(student.whatsappOptOutPendingAt, null);
  assert.deepEqual(student.whatsappOptInAt, optInAt);
  assert.equal(result.student.status, "subscribed");
});

test("an admin cannot resubscribe a student without a valid Tunisian mobile", async (t) => {
  const student = subscribedStudent({ whatsappOptIn: false, phone: "71 123 456" });
  setup(t, [student]);
  await assert.rejects(() => resubscribeWhatsAppStudentByAdmin(student._id, { _id: newId() }), (error) => error.statusCode === 400);
  assert.equal(student.whatsappOptIn, false);
});

test("the consent view shows the waiting state and when it expires", async (t) => {
  const pendingAt = new Date("2026-12-24T09:00:00Z");
  const student = subscribedStudent({ whatsappOptOutPendingAt: pendingAt, whatsappOptOutPendingSource: "whatsapp_text" });
  setup(t, [student]);
  const { student: view, history } = await getWhatsAppStudentConsent(student._id);
  assert.equal(view.status, "pending");
  assert.deepEqual(view.pendingSince, pendingAt);
  assert.equal(view.pendingSource, "whatsapp_text");
  assert.equal(view.pendingExpiresAt.getTime(), pendingAt.getTime() + OPT_OUT_CONFIRMATION_WINDOW_MS);
  assert.deepEqual(history, []);
});

const at = (iso) => ({ receivedAt: new Date(iso) });

test("a replayed STOP after the student answered No does not reopen the request (idempotent per message)", async (t) => {
  const student = subscribedStudent();
  const db = setup(t, [student]);
  const senders = fakeSenders();
  const stop = incoming(db, "wamid.stop-1", "opt_out", at("2026-12-24T10:00:00Z"));
  await handleWhatsAppConsentReply(stop, senders, NOW);
  await handleWhatsAppConsentReply(incoming(db, "wamid.no-1", "confirm_no", at("2026-12-24T10:01:00Z")), senders, NOW);

  // Le même STOP rejoué (événement repris après une coupure) : rien ne bouge.
  assert.deepEqual(await handleWhatsAppConsentReply(stop, senders, NOW), { outcome: "duplicate" });
  assert.equal(student.whatsappOptOutPendingAt, null);
  assert.equal(await expirePendingWhatsAppOptOuts(new Date(NOW.getTime() + OPT_OUT_CONFIRMATION_WINDOW_MS + 60_000)), 0);
  assert.equal(student.whatsappOptIn, true);
  assert.deepEqual(db.events.map((event) => event.action), ["opt_out_requested", "opt_out_cancelled"]);
});

test("a replayed Yes after an admin resubscription does not unsubscribe the student again", async (t) => {
  const student = subscribedStudent();
  const db = setup(t, [student]);
  const senders = fakeSenders();
  await handleWhatsAppConsentReply(incoming(db, "wamid.stop-1", "opt_out", at("2026-12-24T10:00:00Z")), senders, NOW);
  const yes = incoming(db, "wamid.yes-1", "confirm_yes", at("2026-12-24T10:01:00Z"));
  await handleWhatsAppConsentReply(yes, senders, NOW);
  await resubscribeWhatsAppStudentByAdmin(student._id, { _id: newId(), name: "Admin" });
  assert.equal(student.whatsappOptIn, true);

  assert.deepEqual(await handleWhatsAppConsentReply(yes, senders, NOW), { outcome: "duplicate" });
  assert.equal(student.whatsappOptIn, true);
  assert.equal(db.events.at(-1).action, "resubscribed");
});

test("an older STOP delivered after a newer No does not undo the student's latest answer", async (t) => {
  const student = subscribedStudent();
  const db = setup(t, [student]);
  const senders = fakeSenders();
  await handleWhatsAppConsentReply(incoming(db, "wamid.stop-1", "opt_out", at("2026-12-24T10:00:00Z")), senders, NOW);
  await handleWhatsAppConsentReply(incoming(db, "wamid.no-1", "confirm_no", at("2026-12-24T10:05:00Z")), senders, NOW);

  // Second STOP tapé à 10:02, livré par Meta après le « Non » de 10:05.
  const late = incoming(db, "wamid.stop-2", "opt_out", at("2026-12-24T10:02:00Z"));
  assert.deepEqual(await handleWhatsAppConsentReply(late, senders, NOW), { outcome: "stale" });
  assert.equal(student.whatsappOptIn, true);
  assert.equal(student.whatsappOptOutPendingAt, null);

  // Un STOP plus récent que le « Non » reste une vraie nouvelle demande.
  const fresh = incoming(db, "wamid.stop-3", "opt_out", at("2026-12-24T10:10:00Z"));
  assert.deepEqual(await handleWhatsAppConsentReply(fresh, senders, NOW), { outcome: "pending" });
});

test("a confirmed stop (Yes or timeout) skips the news still queued for the student", async (t) => {
  const yesStudent = subscribedStudent();
  const lateStudent = subscribedStudent({ phone: "21655111222", whatsappOptOutPendingAt: new Date(NOW.getTime() - OPT_OUT_CONFIRMATION_WINDOW_MS - 60_000) });
  const db = setup(t, [yesStudent, lateStudent]);
  db.messages.push(
    { _id: newId(), student: yesStudent._id, status: "pending", errorCode: "131016" },
    { _id: newId(), student: yesStudent._id, status: "read" },
    { _id: newId(), student: lateStudent._id, status: "pending" },
  );
  const senders = fakeSenders();
  await handleWhatsAppConsentReply(incoming(db, "wamid.stop-1", "opt_out"), senders, NOW);
  assert.equal(db.messages[0].status, "pending");
  await handleWhatsAppConsentReply(incoming(db, "wamid.yes-1", "confirm_yes"), senders, NOW);
  assert.equal(db.messages[0].status, "skipped");
  assert.equal(db.messages[0].errorCode, "");
  assert.equal(db.messages[1].status, "read");

  await expirePendingWhatsAppOptOuts(NOW);
  assert.equal(db.messages[2].status, "skipped");
});

test("an admin resubscription that races a Yes is refused instead of erasing the stop", async (t) => {
  const student = subscribedStudent({ whatsappOptOutPendingAt: new Date("2026-12-24T09:00:00Z") });
  const db = setup(t, [student]);
  // L'admin a lu l'étudiant « en attente », puis le « Oui » arrive avant l'écriture.
  const snapshot = { ...student };
  User.findOne.mock.mockImplementationOnce(() => ({ select() { return this; }, lean: async () => snapshot }));
  Object.assign(student, { whatsappOptIn: false, whatsappOptOutAt: NOW, whatsappOptOutPendingAt: null });

  await assert.rejects(() => resubscribeWhatsAppStudentByAdmin(student._id, { _id: newId(), name: "Admin" }), (error) => error.statusCode === 409);
  assert.equal(student.whatsappOptIn, false);
  assert.deepEqual(student.whatsappOptOutAt, NOW);
  assert.equal(db.events.length, 0);
});
