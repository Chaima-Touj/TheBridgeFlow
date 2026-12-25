import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import News from "../models/news.model.js";
import Notification from "../models/notification.model.js";
import User from "../models/users.model.js";
import WhatsAppConsentEvent from "../models/whatsappConsentEvent.model.js";
import WhatsAppConversation from "../models/whatsappConversation.model.js";
import WhatsAppIncoming from "../models/whatsappIncoming.model.js";
import WhatsAppMessage from "../models/whatsappMessage.model.js";
import WhatsAppOutgoing from "../models/whatsappOutgoing.model.js";
import WhatsAppRateLimit from "../models/whatsappRateLimit.model.js";
import WhatsAppWebhookEvent from "../models/whatsappWebhookEvent.model.js";
import {
  enqueueWhatsAppWebhook,
  getWhatsAppDailyUsage,
  processWhatsAppWebhookJobs,
  requeueFailedWhatsAppMessages,
} from "../services/whatsappCloud.service.js";
import {
  sweepInterruptedWhatsAppOutgoing,
  sweepInterruptedWhatsAppOutgoingIfDue,
} from "../services/whatsappInbox.service.js";
import { resetWhatsAppTemplateCache } from "../services/whatsappTemplates.service.js";
import {
  getWhatsAppConversation,
  getWhatsAppConversationMessages,
  getWhatsAppUnreadCount,
  linkWhatsAppConversation,
  listWhatsAppConversations,
  listWhatsAppTemplates,
  markWhatsAppConversationRead,
  searchWhatsAppStudents,
  sendWhatsAppConversationMessage,
  sendWhatsAppConversationTemplate,
  unlinkWhatsAppConversation,
} from "../controllers/whatsappInbox.controller.js";
import { getWhatsAppStudentConsent, resubscribeWhatsAppStudent } from "../controllers/whatsapp.controller.js";
import { createFakeDb } from "./helpers/fakeMongo.js";

/* Messagerie WhatsApp de l'admin, de bout en bout dans le processus :
   webhook → conversation → réponse → statuts, sur une base en mémoire
   (tests/helpers/fakeMongo.js) avec un faux Meta (fetch remplacé). Rien ne
   part vers Meta ni vers une vraie base. */

const { ObjectId } = mongoose.Types;
const MODELS = [
  User, News, Notification, WhatsAppConsentEvent, WhatsAppConversation, WhatsAppIncoming,
  WhatsAppMessage, WhatsAppOutgoing, WhatsAppRateLimit, WhatsAppWebhookEvent,
];
const TOKEN = "test-token-inbox-0001";
const PHONE = "21622345678";
const UNKNOWN = "21654185084";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const REPONSE_TEMPLATE = {
  name: "reponse_9antra",
  language: "fr",
  status: "APPROVED",
  category: "UTILITY",
  parameter_format: "POSITIONAL",
  components: [
    {
      type: "BODY",
      text: "Bonjour {{1}}, l'équipe 9antra.tn a répondu à votre message : {{2}}\n\nRépondez directement à ce message pour poursuivre l'échange.",
      example: { body_text: [["Amel", "la formation commence le 3 mars"]] },
    },
  ],
};
const NEWS_TEMPLATE = {
  name: "actualite_9antra",
  language: "fr",
  status: "APPROVED",
  category: "MARKETING",
  components: [{ type: "BODY", text: "Nouvelle actualité : {{1}} {{2}}" }],
};

function setEnv(t, values) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function fakeMeta(t) {
  const meta = { calls: [], respond: null, templates: [REPONSE_TEMPLATE, NEWS_TEMPLATE], nextId: 0 };
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    const call = { url: String(url), method: options.method || "GET", body, auth: options.headers?.Authorization };
    meta.calls.push(call);
    const reply = meta.respond?.(call) ?? defaultReply(call, meta);
    if (reply instanceof Error) throw reply;
    return { ok: reply.status < 400, status: reply.status, json: async () => reply.body };
  });
  meta.sends = () => meta.calls.filter((call) => call.body?.type);
  meta.reads = () => meta.calls.filter((call) => call.body?.status === "read");
  meta.templateReads = () => meta.calls.filter((call) => call.method === "GET");
  return meta;
}

function defaultReply(call, meta) {
  if (call.method === "GET" && call.url.includes("/message_templates")) return { status: 200, body: { data: meta.templates } };
  if (call.body?.status === "read") return { status: 200, body: { success: true } };
  meta.nextId += 1;
  return { status: 200, body: { messages: [{ id: `wamid.out.${meta.nextId}` }] } };
}

const metaError = (status, code, message = `meta ${code}`, details = "") => ({
  status,
  body: { error: { code, message, ...(details ? { error_data: { details } } : {}), fbtrace_id: "trace-1" } },
});

let counter = 0;
const unique = () => { counter += 1; return counter; };

function studentDoc(fields = {}) {
  const n = unique();
  return {
    _id: new ObjectId(),
    role: "étudiant",
    name: "Amel Ben Salah",
    email: `student${n}@x.tn`,
    phone: "+216 22 345 678",
    isVerified: true,
    isActive: true,
    whatsappOptIn: true,
    whatsappOptInAt: new Date("2026-01-01T00:00:00Z"),
    whatsappOptOutAt: null,
    whatsappOptOutPendingAt: null,
    ...fields,
  };
}

function adminDoc(fields = {}) {
  const n = unique();
  return { _id: new ObjectId(), role: "admin", name: `Admin ${n}`, email: `admin${n}@9antra.tn`, isVerified: true, isActive: true, ...fields };
}

async function setup(t, { env = {}, students = [], admins = [adminDoc({ name: "Sarra Admin" })] } = {}) {
  const db = createFakeDb(t, MODELS);
  setEnv(t, {
    WA_SEND_ENABLED: "true",
    WA_TOKEN: TOKEN,
    WA_PHONE_NUMBER_ID: "test-phone-id",
    WA_API_VERSION: "v27.0",
    WA_WABA_ID: "test-waba",
    WA_DAILY_LIMIT: "250",
    CLIENT_URL: "https://9antra.tn",
    ...env,
  });
  const logs = { info: [], error: [], warn: [] };
  for (const level of ["info", "error", "warn"]) {
    t.mock.method(console, level, (...args) => { logs[level].push(args); });
  }
  resetWhatsAppTemplateCache();
  const meta = fakeMeta(t);
  if (students.length) await db.seed(User, students);
  if (admins.length) await db.seed(User, admins);
  return { db, meta, logs, admin: admins[0] };
}

let rawSeq = 0;
async function webhook(value) {
  rawSeq += 1;
  const payload = { entry: [{ changes: [{ value }] }] };
  // Corps brut différent à chaque appel (la clé d'événement est son empreinte).
  await enqueueWhatsAppWebhook(Buffer.from(`${JSON.stringify(payload)}${" ".repeat(rawSeq)}`), payload);
  await processWhatsAppWebhookJobs();
}

const ts = (date) => String(Math.floor(date.getTime() / 1000));
const ago = (ms) => new Date(Date.now() - ms);
const textIn = (from, id, body, at = ago(5 * MINUTE)) => ({ messages: [{ from, id, timestamp: ts(at), type: "text", text: { body } }] });
const imageIn = (from, id, at = ago(MINUTE)) => ({ messages: [{ from, id, timestamp: ts(at), type: "image", image: { id: "media-1" } }] });
const statusIn = (wamid, status, at, errors) => ({ statuses: [{ id: wamid, status, timestamp: ts(at), recipient_id: "x", ...(errors ? { errors } : {}) }] });

function call(handler, req = {}) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      headersSent: false,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; this.headersSent = true; resolve(this); return this; },
    };
    handler({ params: {}, query: {}, body: {}, ...req }, res, (error) => (error ? reject(error) : resolve(res)));
  });
}

const send = (admin, phone, body) => call(sendWhatsAppConversationMessage, { params: { phone }, body, user: admin });
const sendTemplate = (admin, phone, body) => call(sendWhatsAppConversationTemplate, { params: { phone }, body, user: admin });
const thread = (phone, query = {}) => call(getWhatsAppConversationMessages, { params: { phone }, query });
const list = (query = {}) => call(listWhatsAppConversations, { query });
const conversationOf = (db, phone) => db.findOne(WhatsAppConversation, { phone });

/* ── Fenêtre de 24 h ─────────────────────────────────────────────────────── */

test("window open: the admin reply is sent as free text, recorded with the admin and the date, and shown in the thread", async (t) => {
  const student = studentDoc();
  const { db, meta, admin } = await setup(t, { students: [student] });
  await webhook(textIn(PHONE, "wamid.in.1", "Bonjour, la formation est en ligne ?"));

  const conversation = conversationOf(db, PHONE);
  assert.equal(conversation.unreadCount, 1);
  assert.equal(String(conversation.student), String(student._id));
  assert.equal(conversation.lastIncomingWamid, "wamid.in.1");
  assert.equal(conversation.lastMessage.direction, "in");

  const res = await send(admin, PHONE, { text: "  Bonjour Amel, en présentiel.  ", clientId: "client-0001" });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.windowClosed, false);
  assert.equal(res.body.message.status, "sent");
  assert.equal(res.body.message.text, "Bonjour Amel, en présentiel.");
  assert.deepEqual(res.body.message.sentBy, { _id: admin._id, name: "Sarra Admin" });
  assert.equal(res.body.message.clientId, "client-0001");

  const [request] = meta.sends();
  assert.equal(request.url, "https://graph.facebook.com/v27.0/test-phone-id/messages");
  assert.equal(request.auth, `Bearer ${TOKEN}`);
  assert.equal(request.body.type, "text");
  assert.equal(request.body.to, PHONE);
  assert.equal(request.body.text.body, "Bonjour Amel, en présentiel.");

  const [stored] = db.docs(WhatsAppOutgoing);
  assert.equal(stored.kind, "text");
  assert.equal(stored.status, "sent");
  assert.equal(stored.wamid, "wamid.out.1");
  assert.equal(String(stored.sentBy), String(admin._id));
  assert.equal(stored.sentByName, "Sarra Admin");
  assert.ok(stored.sentAt instanceof Date);
  assert.equal(String(stored.student), String(student._id));
  assert.equal(conversationOf(db, PHONE).lastMessage.status, "sent");
  assert.equal(conversationOf(db, PHONE).lastMessage.direction, "out");

  const messages = (await thread(PHONE)).body.messages;
  assert.deepEqual(messages.map((message) => [message.direction, message.kind]), [["in", "text"], ["out", "text"]]);
  assert.equal(messages[1].sentBy.name, "Sarra Admin");
});

test("window closed: 409 WINDOW_CLOSED, nothing is sent nor recorded", async (t) => {
  const { db, meta, admin } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.in.old", "Bonjour", ago(25 * HOUR)));

  const res = await send(admin, PHONE, { text: "Bonjour", clientId: "client-closed-1" });
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, "WINDOW_CLOSED");
  assert.equal(meta.sends().length, 0);
  assert.equal(db.docs(WhatsAppOutgoing).length, 0);

  const { conversation } = (await call(getWhatsAppConversation, { params: { phone: PHONE } })).body;
  assert.equal(conversation.windowOpen, false);
  assert.ok(conversation.windowExpiresAt < new Date());
  assert.equal(conversation.canSendTemplate, true);
});

test("the window closes during the send (Meta 131047): failed with windowClosed: true, readable reason without the token, never resent", async (t) => {
  const { db, meta, admin } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.in.2", "Bonjour"));
  meta.respond = (request) => (request.body?.type === "text"
    ? metaError(400, 131047, `Re-engagement message (${TOKEN})`, "More than 24 hours have passed since the customer last replied.")
    : null);

  const res = await send(admin, PHONE, { text: "Réponse tardive", clientId: "client-131047" });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.windowClosed, true);
  assert.equal(res.body.message.status, "failed");
  assert.equal(res.body.message.errorCode, "131047");
  assert.match(res.body.message.errorMessage, /Re-engagement message/);
  assert.match(res.body.message.errorMessage, /24 hours/);
  assert.equal(res.body.message.errorMessage.includes(TOKEN), false);
  assert.equal(res.body.message.uncertain, false);
  const [stored] = db.docs(WhatsAppOutgoing);
  assert.equal(stored.status, "failed");
  assert.equal(stored.errorMessage.includes(TOKEN), false);
  assert.equal(conversationOf(db, PHONE).lastMessage.status, "failed");

  // Même clientId (« Réessayer ») : rien n'est renvoyé.
  const again = await send(admin, PHONE, { text: "Réponse tardive", clientId: "client-131047" });
  assert.equal(again.statusCode, 200);
  assert.equal(again.body.windowClosed, true);
  assert.equal(meta.sends().length, 1);
});

test("double click with the same clientId: one Meta call, one record", async (t) => {
  const { db, meta, admin } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.in.3", "Bonjour"));

  const [first, second] = await Promise.all([
    send(admin, PHONE, { text: "Une seule fois", clientId: "client-double" }),
    send(admin, PHONE, { text: "Une seule fois", clientId: "client-double" }),
  ]);
  assert.deepEqual([first.statusCode, second.statusCode].sort(), [200, 201]);
  assert.equal(meta.sends().length, 1);
  assert.equal(db.docs(WhatsAppOutgoing).length, 1);

  const later = await send(admin, PHONE, { text: "Une seule fois", clientId: "client-double" });
  assert.equal(later.statusCode, 200);
  assert.equal(later.body.message.status, "sent");
  assert.equal(meta.sends().length, 1);
});

test("an uncertain failure (timeout) is failed with uncertain: true and never resent", async (t) => {
  const { db, meta, admin } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.in.4", "Bonjour"));
  meta.respond = (request) => (request.body?.type === "text"
    ? Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" })
    : null);

  const res = await send(admin, PHONE, { text: "Peut-être reçu", clientId: "client-timeout" });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.message.status, "failed");
  assert.equal(res.body.message.errorCode, "TIMEOUT");
  assert.equal(res.body.message.uncertain, true);
  assert.equal(db.docs(WhatsAppOutgoing)[0].uncertain, true);

  meta.respond = null;
  assert.equal((await send(admin, PHONE, { text: "Peut-être reçu", clientId: "client-timeout" })).statusCode, 200);
  assert.equal(meta.sends().length, 1, "never resent");
  const [message] = (await thread(PHONE)).body.messages.filter((item) => item.direction === "out");
  assert.equal(message.uncertain, true);
});

test("interrupted sends (still 'sending' after 2 min) are swept to failed SEND_INTERRUPTED, at most once a minute", async (t) => {
  const { db } = await setup(t);
  const now = new Date();
  await db.seed(WhatsAppOutgoing, [
    { phone: PHONE, kind: "text", text: "a", clientId: "client-old-1", status: "sending", sendStartedAt: new Date(now.getTime() - 3 * MINUTE) },
    { phone: PHONE, kind: "text", text: "b", clientId: "client-new-1", status: "sending", sendStartedAt: new Date(now.getTime() - 30_000) },
    { phone: PHONE, kind: "text", text: "c", clientId: "client-sent-1", status: "sent", wamid: "wamid.ok", sendStartedAt: new Date(now.getTime() - 10 * MINUTE) },
  ]);
  assert.equal(await sweepInterruptedWhatsAppOutgoing(now), 1);
  const [old, recent, sent] = db.docs(WhatsAppOutgoing);
  assert.equal(old.status, "failed");
  assert.equal(old.errorCode, "SEND_INTERRUPTED");
  assert.equal(old.uncertain, true);
  assert.equal(recent.status, "sending");
  assert.equal(sent.status, "sent");

  const later = new Date(now.getTime() + 2 * MINUTE);
  await sweepInterruptedWhatsAppOutgoingIfDue(later);
  assert.equal(await sweepInterruptedWhatsAppOutgoingIfDue(new Date(later.getTime() + 1000)), 0, "throttled");
});

test("validation: bad number or clientId (400), empty or too long text (TEXT_INVALID), unknown conversation (404), sending disabled (503, nothing recorded)", async (t) => {
  const { db, meta, admin } = await setup(t, { students: [studentDoc()] });
  assert.equal((await send(admin, "22345678", { text: "x", clientId: "client-valid" })).statusCode, 400);
  assert.equal((await send(admin, PHONE, { text: "x", clientId: "bad id!" })).statusCode, 400);
  assert.equal((await send(admin, PHONE, { text: "   ", clientId: "client-valid" })).body.code, "TEXT_INVALID");
  assert.equal((await send(admin, PHONE, { text: "x".repeat(4097), clientId: "client-valid" })).body.code, "TEXT_INVALID");
  assert.equal((await send(admin, PHONE, { text: "x", clientId: "client-valid" })).statusCode, 404);

  await webhook(textIn(PHONE, "wamid.in.5", "Bonjour"));
  process.env.WA_SEND_ENABLED = "false";
  const disabled = await send(admin, PHONE, { text: "x", clientId: "client-valid" });
  assert.equal(disabled.statusCode, 503);
  assert.equal(disabled.body.code, "SENDING_DISABLED");
  assert.equal(db.docs(WhatsAppOutgoing).length, 0);
  assert.equal(meta.calls.length, 0);
});

/* ── Statuts ─────────────────────────────────────────────────────────────── */

test("out-of-order statuses on an admin reply: read then delivered stays read; a late failed or sent is ignored", async (t) => {
  const { db, admin } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.in.6", "Bonjour"));
  const res = await send(admin, PHONE, { text: "Bonjour !", clientId: "client-status" });
  const wamid = db.docs(WhatsAppOutgoing)[0].wamid;
  const base = Date.now();

  await webhook(statusIn(wamid, "read", new Date(base + 20_000)));
  await webhook(statusIn(wamid, "delivered", new Date(base + 10_000)));
  await webhook(statusIn(wamid, "failed", new Date(base + 30_000), [{ code: 131026, title: "Message undeliverable" }]));
  await webhook(statusIn(wamid, "sent", new Date(base + 5_000)));

  const stored = db.docs(WhatsAppOutgoing)[0];
  assert.equal(stored.status, "read");
  assert.equal(stored.errorCode, "");
  assert.equal(conversationOf(db, PHONE).lastMessage.status, "read");
  assert.equal(db.find(WhatsAppWebhookEvent, { status: { $ne: "processed" } }).length, 0, "every webhook processed");
  const out = (await thread(PHONE)).body.messages.find((message) => message.id === res.body.message.id);
  assert.equal(out.status, "read");
});

test("a failed status (after sent) is shown with its reason; the preview follows", async (t) => {
  const { db, admin } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.in.7", "Bonjour"));
  await send(admin, PHONE, { text: "Bonjour !", clientId: "client-status-2" });
  const wamid = db.docs(WhatsAppOutgoing)[0].wamid;
  await webhook(statusIn(wamid, "failed", new Date(Date.now() + 5000), [{ code: 131026, title: "Message undeliverable", error_data: { details: "Not a WhatsApp user" } }]));
  const stored = db.docs(WhatsAppOutgoing)[0];
  assert.equal(stored.status, "failed");
  assert.equal(stored.errorCode, "131026");
  assert.equal(stored.errorMessage, "Not a WhatsApp user");
  assert.equal(conversationOf(db, PHONE).lastMessage.status, "failed");
});

/* ── Numéros inconnus, désinscrits ───────────────────────────────────────── */

test("an unknown number stays 'Inconnu', can be linked and unlinked without touching the profile, and its STOP blocks templates", async (t) => {
  const other = studentDoc({ name: "Youssef Mejri", phone: "+216 98 765 432" });
  const { db, meta, admin } = await setup(t, { students: [other] });
  await webhook(textIn(UNKNOWN, "wamid.u.1", "Bonjour, c'est pour l'inscription au bootcamp"));

  let body = (await list()).body;
  assert.equal(body.conversations.length, 1);
  assert.equal(body.conversations[0].student, null);
  assert.equal(body.conversations[0].linked, false);
  assert.equal(body.counts.unknown, 1);
  assert.equal((await list({ filter: "unknown" })).body.total, 1);

  const [notification] = db.docs(Notification);
  assert.equal(notification.message, "+216 54 185 084 vous a écrit.");
  assert.deepEqual(notification.i18n, { key: "whatsappMessage", params: { name: "", phone: "+216 54 185 084" } });
  assert.equal(notification.link, `/dashboard/admin/whatsapp?tab=conversations&phone=${UNKNOWN}`);

  const linked = await call(linkWhatsAppConversation, { params: { phone: UNKNOWN }, body: { studentId: String(other._id) }, user: admin });
  assert.equal(linked.body.conversation.linked, true);
  assert.equal(String(linked.body.conversation.student._id), String(other._id));
  assert.equal(linked.body.conversation.linkedByName, "Sarra Admin");
  assert.equal(db.findOne(User, { _id: other._id }).phone, "+216 98 765 432", "profile phone unchanged");
  assert.equal((await list({ filter: "unknown" })).body.total, 0);
  assert.equal((await call(linkWhatsAppConversation, { params: { phone: UNKNOWN }, body: { studentId: String(new ObjectId()) }, user: admin })).statusCode, 404);

  const unlinked = await call(unlinkWhatsAppConversation, { params: { phone: UNKNOWN }, user: admin });
  assert.equal(unlinked.body.conversation.student, null);
  assert.equal(unlinked.body.conversation.linked, false);

  await webhook(textIn(UNKNOWN, "wamid.u.stop", "STOP"));
  const conversation = conversationOf(db, UNKNOWN);
  assert.ok(conversation.optedOutAt instanceof Date);
  assert.equal(conversation.unreadCount, 1, "a STOP is not an unread message");
  const view = (await call(getWhatsAppConversation, { params: { phone: UNKNOWN } })).body.conversation;
  assert.equal(view.optedOut, true);
  assert.equal(view.canSendTemplate, false);
  assert.equal(view.templateBlockedReason, "opted_out");
  assert.equal((await list({ filter: "unsubscribed" })).body.total, 1);

  const refused = await sendTemplate(admin, UNKNOWN, { name: "reponse_9antra", language: "fr", variables: { 1: "x", 2: "y" }, clientId: "client-unknown-t" });
  assert.equal(refused.statusCode, 403);
  assert.equal(refused.body.code, "RECIPIENT_UNSUBSCRIBED");
  assert.equal(meta.calls.length, 0, "no Meta call at all (not even the template list)");
  // Réponse libre à son propre message, dans les 24 h : autorisée.
  assert.equal((await send(admin, UNKNOWN, { text: "C'est noté.", clientId: "client-unknown-x" })).statusCode, 201);
});

test("unsubscribed and pending students: free text allowed inside the window, templates refused (403)", async (t) => {
  const unsubscribed = studentDoc({ name: "Nour Trabelsi", phone: "+216 55 111 222", whatsappOptIn: false, whatsappOptOutAt: ago(2 * HOUR) });
  const pending = studentDoc({ name: "Youssef Mejri", phone: "+216 55 111 333", whatsappOptOutPendingAt: ago(HOUR) });
  const { meta, admin } = await setup(t, { students: [unsubscribed, pending] });
  await webhook(textIn("21655111222", "wamid.unsub.1", "Une question svp"));
  await webhook(textIn("21655111333", "wamid.pend.1", "Bonjour"));

  assert.equal((await send(admin, "21655111222", { text: "Bien sûr", clientId: "client-unsub-1" })).statusCode, 201);
  assert.equal((await send(admin, "21655111333", { text: "Bonjour", clientId: "client-pend-1" })).statusCode, 201);

  const toUnsubscribed = await sendTemplate(admin, "21655111222", { name: "reponse_9antra", language: "fr", variables: { 1: "Nour", 2: "x" }, clientId: "client-unsub-t" });
  assert.equal(toUnsubscribed.statusCode, 403);
  assert.equal(toUnsubscribed.body.code, "RECIPIENT_UNSUBSCRIBED");
  assert.equal(toUnsubscribed.body.reason, "unsubscribed");
  const toPending = await sendTemplate(admin, "21655111333", { name: "reponse_9antra", language: "fr", variables: { 1: "Youssef", 2: "x" }, clientId: "client-pend-t" });
  assert.equal(toPending.statusCode, 403);
  assert.equal(toPending.body.reason, "pending");
  assert.equal(meta.sends().filter((request) => request.body.type === "template").length, 0);

  const body = (await list()).body;
  const byPhone = Object.fromEntries(body.conversations.map((item) => [item.phone, item]));
  assert.equal(byPhone["21655111222"].student.consentStatus, "unsubscribed");
  assert.equal(byPhone["21655111222"].templateBlockedReason, "unsubscribed");
  assert.equal(byPhone["21655111333"].student.consentStatus, "pending");
  assert.equal(byPhone["21655111333"].canSendTemplate, false);
  assert.equal(body.counts.unsubscribed, 1);
  assert.deepEqual((await list({ filter: "unsubscribed" })).body.conversations.map((item) => item.phone), ["21655111222"]);
});

/* ── Non lus, cloche, lecture ────────────────────────────────────────────── */

test("unread counter: consent replies and replayed webhooks do not count; one bell notification per admin per newly unread conversation", async (t) => {
  const student = studentDoc();
  const admins = [adminDoc({ name: "Admin A" }), adminDoc({ name: "Admin B" }), adminDoc({ name: "Inactive", isActive: false })];
  const { db, admin } = await setup(t, { students: [student], admins });
  const hello = textIn(PHONE, "wamid.n.1", "Bonjour");
  await webhook(hello);
  assert.equal(conversationOf(db, PHONE).unreadCount, 1);
  assert.equal(db.docs(Notification).length, 2, "one per active admin");
  assert.deepEqual(db.docs(Notification)[0].i18n, { key: "whatsappMessage", params: { name: "Amel Ben Salah", phone: "+216 22 345 678" } });
  assert.equal(db.docs(Notification)[0].message, "Amel Ben Salah vous a écrit.");

  await webhook(hello); // même message rejoué (autre corps brut)
  assert.equal(conversationOf(db, PHONE).unreadCount, 1);
  assert.equal(db.docs(WhatsAppIncoming).length, 1);
  assert.equal(db.docs(Notification).length, 2);

  await webhook(textIn(PHONE, "wamid.n.2", "Vous êtes là ?", ago(4 * MINUTE)));
  assert.equal(conversationOf(db, PHONE).unreadCount, 2);
  assert.equal(db.docs(Notification).length, 2, "already unread: no new notification");

  // STOP (clic de consentement) : affiché dans le fil, mais ni non lu ni cloche.
  await webhook({ messages: [{ from: PHONE, id: "wamid.n.stop", timestamp: ts(ago(3 * MINUTE)), type: "button", button: { text: "Arreter les messages", payload: "Arreter les messages" } }] });
  assert.equal(conversationOf(db, PHONE).unreadCount, 2);
  assert.equal(db.docs(Notification).length, 2);
  assert.equal((await call(getWhatsAppUnreadCount, { user: admin })).body.unreadConversations, 1);

  await call(markWhatsAppConversationRead, { params: { phone: PHONE }, user: admin });
  assert.equal(conversationOf(db, PHONE).unreadCount, 0);
  assert.ok(db.docs(Notification).every((item) => item.isRead === true), "bell notifications of this conversation read for every admin");
  await webhook(textIn(PHONE, "wamid.n.3", "Merci", ago(MINUTE)));
  assert.equal(conversationOf(db, PHONE).unreadCount, 1);
  assert.equal(db.docs(Notification).length, 4);
});

test("read: unread back to zero and one read receipt per incoming wamid (not again on a second open); skipped when sending is disabled; a refused receipt is retried later", async (t) => {
  const { db, meta, admin } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.r.1", "Bonjour"));

  const first = await call(markWhatsAppConversationRead, { params: { phone: PHONE }, user: admin });
  assert.equal(first.body.readReceipt, "sent");
  assert.equal(first.body.conversation.unreadCount, 0);
  assert.deepEqual(meta.reads().map((request) => request.body), [{ messaging_product: "whatsapp", status: "read", message_id: "wamid.r.1" }]);
  assert.equal(meta.reads()[0].url, "https://graph.facebook.com/v27.0/test-phone-id/messages");
  assert.equal(conversationOf(db, PHONE).readReceiptWamid, "wamid.r.1");
  assert.ok(conversationOf(db, PHONE).lastReadAt instanceof Date);
  assert.equal(String(conversationOf(db, PHONE).lastReadBy), String(admin._id));

  assert.equal((await call(markWhatsAppConversationRead, { params: { phone: PHONE }, user: admin })).body.readReceipt, "skipped");
  assert.equal(meta.reads().length, 1);

  await webhook(textIn(PHONE, "wamid.r.2", "Encore moi", ago(MINUTE)));
  process.env.WA_SEND_ENABLED = "false";
  const disabled = await call(markWhatsAppConversationRead, { params: { phone: PHONE }, user: admin });
  assert.equal(disabled.body.readReceipt, "skipped");
  assert.equal(disabled.body.conversation.unreadCount, 0);
  assert.equal(meta.reads().length, 1);

  process.env.WA_SEND_ENABLED = "true";
  meta.respond = (request) => (request.body?.status === "read" ? metaError(500, 131000, "Something went wrong") : null);
  assert.equal((await call(markWhatsAppConversationRead, { params: { phone: PHONE }, user: admin })).body.readReceipt, "failed");
  assert.equal(conversationOf(db, PHONE).readReceiptWamid, "wamid.r.1", "claim reverted");
  meta.respond = null;
  assert.equal((await call(markWhatsAppConversationRead, { params: { phone: PHONE }, user: admin })).body.readReceipt, "sent");
  assert.deepEqual(meta.reads().map((request) => request.body.message_id), ["wamid.r.1", "wamid.r.2", "wamid.r.2"]);
});

/* ── Modèles ─────────────────────────────────────────────────────────────── */

test("templates: only APPROVED + UTILITY are listed, Meta's real category and status are logged, the list is cached", async (t) => {
  const { meta, logs, admin } = await setup(t);
  meta.templates = [
    REPONSE_TEMPLATE,
    NEWS_TEMPLATE,
    { name: "rappel_inscription", language: "fr", status: "PENDING", category: "UTILITY", components: [{ type: "BODY", text: "Rappel {{1}}" }] },
    { name: "affiche", language: "fr", status: "APPROVED", category: "UTILITY", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Voir l'affiche" }] },
  ];
  const res = await call(listWhatsAppTemplates, { user: admin });
  assert.equal(res.body.configured, true);
  assert.deepEqual(res.body.templates.map((template) => template.name), ["reponse_9antra", "affiche"]);
  const [reponse, affiche] = res.body.templates;
  assert.equal(reponse.supported, true);
  assert.equal(reponse.parameterFormat, "POSITIONAL");
  assert.deepEqual(reponse.variables.map(({ key, component, example }) => ({ key, component, example })), [
    { key: "1", component: "body", example: "Amel" },
    { key: "2", component: "body", example: "la formation commence le 3 mars" },
  ]);
  assert.equal(affiche.supported, false);
  assert.match(affiche.unsupportedReason, /image/);
  assert.deepEqual(res.body.ignored, [
    { name: "actualite_9antra", language: "fr", status: "APPROVED", category: "MARKETING" },
    { name: "rappel_inscription", language: "fr", status: "PENDING", category: "UTILITY" },
  ]);
  assert.ok(res.body.fetchedAt instanceof Date);

  const [request] = meta.templateReads();
  assert.equal(request.url, "https://graph.facebook.com/v27.0/test-waba/message_templates?fields=name,language,status,category,components,parameter_format&limit=100");
  assert.equal(request.auth, `Bearer ${TOKEN}`);
  const logged = logs.info.find(([label]) => label === "[whatsapp-templates] Modèles renvoyés par Meta");
  assert.deepEqual(logged[1], [
    { name: "reponse_9antra", language: "fr", status: "APPROVED", category: "UTILITY" },
    { name: "actualite_9antra", language: "fr", status: "APPROVED", category: "MARKETING" },
    { name: "rappel_inscription", language: "fr", status: "PENDING", category: "UTILITY" },
    { name: "affiche", language: "fr", status: "APPROVED", category: "UTILITY" },
  ]);
  assert.equal(JSON.stringify(logs).includes(TOKEN), false, "the token is never logged");

  await call(listWhatsAppTemplates, { user: admin });
  assert.equal(meta.templateReads().length, 1, "served from the cache");
  await call(listWhatsAppTemplates, { user: admin, query: { refresh: "1" } });
  assert.equal(meta.templateReads().length, 2, "refresh=1 bypasses the cache");
});

test("templates: when Meta reclassifies reponse_9antra as MARKETING, the eligible list is empty and the reason is in 'ignored'", async (t) => {
  const { meta, admin } = await setup(t);
  meta.templates = [{ ...REPONSE_TEMPLATE, category: "MARKETING" }, { ...NEWS_TEMPLATE, status: "REJECTED" }];
  const res = await call(listWhatsAppTemplates, { user: admin });
  assert.equal(res.body.configured, true);
  assert.deepEqual(res.body.templates, []);
  assert.deepEqual(res.body.ignored, [
    { name: "reponse_9antra", language: "fr", status: "APPROVED", category: "MARKETING" },
    { name: "actualite_9antra", language: "fr", status: "REJECTED", category: "MARKETING" },
  ]);
});

test("templates: not configured without WA_WABA_ID (no Meta call); Meta failure → 502 TEMPLATES_UNAVAILABLE with a redacted log; pages are followed on graph.facebook.com only", async (t) => {
  const { meta, logs, admin } = await setup(t, { env: { WA_WABA_ID: undefined } });
  assert.deepEqual((await call(listWhatsAppTemplates, { user: admin })).body, { configured: false, templates: [], ignored: [], fetchedAt: null });
  assert.equal(meta.calls.length, 0);

  process.env.WA_WABA_ID = "test-waba";
  meta.respond = () => metaError(400, 100, `Unsupported get request ${TOKEN}`);
  const failed = await call(listWhatsAppTemplates, { user: admin });
  assert.equal(failed.statusCode, 502);
  assert.equal(failed.body.code, "TEMPLATES_UNAVAILABLE");
  assert.equal(JSON.stringify(logs).includes(TOKEN), false);
  assert.ok(logs.error.some(([label]) => label === "[whatsapp-templates] Lecture des modèles impossible"));

  let page = 0;
  meta.respond = () => {
    page += 1;
    if (page === 1) return { status: 200, body: { data: [REPONSE_TEMPLATE], paging: { next: "https://graph.facebook.com/v27.0/test-waba/message_templates?after=abc" } } };
    return { status: 200, body: { data: [{ ...NEWS_TEMPLATE, category: "UTILITY", name: "page_deux" }], paging: { next: "https://evil.example/steal" } } };
  };
  const res = await call(listWhatsAppTemplates, { user: admin, query: { refresh: "1" } });
  assert.deepEqual(res.body.templates.map((template) => template.name), ["reponse_9antra", "page_deux"]);
  assert.ok(meta.calls.every((request) => request.url.startsWith("https://graph.facebook.com/")));
});

test("template send (window closed): eligible template only, every variable required and cleaned, rendered text recorded", async (t) => {
  const student = studentDoc();
  const { db, meta, admin } = await setup(t, { students: [student] });
  meta.templates = [
    REPONSE_TEMPLATE,
    NEWS_TEMPLATE,
    { name: "affiche", language: "fr", status: "APPROVED", category: "UTILITY", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Voir" }] },
  ];
  await webhook(textIn(PHONE, "wamid.t.1", "Bonjour", ago(2 * 24 * HOUR)));

  const missing = await sendTemplate(admin, PHONE, { name: "reponse_9antra", language: "fr", variables: { 1: "Amel", 2: "   " }, clientId: "client-tpl-0" });
  assert.equal(missing.statusCode, 400);
  assert.equal(missing.body.code, "VARIABLES_INVALID");
  assert.deepEqual(missing.body.missing, ["2"]);
  const tooLong = await sendTemplate(admin, PHONE, { name: "reponse_9antra", language: "fr", variables: { 1: "Amel", 2: "x".repeat(1001) }, clientId: "client-tpl-0" });
  assert.deepEqual(tooLong.body.missing, ["2"]);
  for (const name of ["actualite_9antra", "affiche", "inexistant"]) {
    const refused = await sendTemplate(admin, PHONE, { name, language: "fr", variables: { 1: "a", 2: "b" }, clientId: "client-tpl-0" });
    assert.equal(refused.statusCode, 400, name);
    assert.equal(refused.body.code, "TEMPLATE_NOT_ALLOWED", name);
  }
  assert.equal(meta.sends().length, 0);

  const res = await sendTemplate(admin, PHONE, {
    name: "reponse_9antra",
    language: "fr",
    variables: { 1: " Amel ", 2: "la formation commence\nle 3 mars,\tle  planning suit" },
    clientId: "client-tpl-1",
  });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.message.kind, "template");
  assert.equal(res.body.message.status, "sent");
  assert.equal(res.body.message.template.name, "reponse_9antra");
  const [request] = meta.sends();
  assert.deepEqual(request.body, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: PHONE,
    type: "template",
    template: {
      name: "reponse_9antra",
      language: { code: "fr" },
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: "Amel" },
          { type: "text", text: "la formation commence le 3 mars, le planning suit" },
        ],
      }],
    },
  });
  const stored = db.docs(WhatsAppOutgoing)[0];
  assert.equal(stored.text, "Bonjour Amel, l'équipe 9antra.tn a répondu à votre message : la formation commence le 3 mars, le planning suit\n\nRépondez directement à ce message pour poursuivre l'échange.");
  assert.equal(stored.template.category, "UTILITY");
  assert.equal(conversationOf(db, PHONE).lastMessage.kind, "template");
});

test("template with header, named variables and a URL button: parameters built as Meta expects", async (t) => {
  const { meta, admin } = await setup(t, { students: [studentDoc()] });
  meta.templates = [{
    name: "rappel_seance",
    language: "fr",
    status: "APPROVED",
    category: "UTILITY",
    parameter_format: "NAMED",
    components: [
      { type: "HEADER", format: "TEXT", text: "Séance {{seance}}", example: { header_text_named_params: [{ param_name: "seance", example: "Data" }] } },
      { type: "BODY", text: "Bonjour {{prenom}}, rendez-vous le {{date}}.", example: { body_text_named_params: [{ param_name: "prenom", example: "Amel" }, { param_name: "date", example: "3 mars" }] } },
      { type: "FOOTER", text: "9antra.tn" },
      { type: "BUTTONS", buttons: [
        { type: "QUICK_REPLY", text: "Merci" },
        { type: "URL", text: "Planning", url: "https://9antra.tn/planning/{{1}}", example: ["https://9antra.tn/planning/data-mars"] },
        { type: "PHONE_NUMBER", text: "Appeler", phone_number: "+21671000000" },
      ] },
    ],
  }];
  await webhook(textIn(PHONE, "wamid.t.2", "Bonjour", ago(30 * HOUR)));
  const listed = (await call(listWhatsAppTemplates, { user: admin })).body.templates[0];
  assert.equal(listed.supported, true);
  assert.deepEqual(listed.variables.map(({ key, example }) => [key, example]), [
    ["header:seance", "Data"],
    ["prenom", "Amel"],
    ["date", "3 mars"],
    ["button:1", "data-mars"],
  ]);
  const res = await sendTemplate(admin, PHONE, {
    name: "rappel_seance",
    language: "fr",
    variables: { "header:seance": "Data", prenom: "Amel", date: "3 mars", "button:1": "data-mars" },
    clientId: "client-tpl-named",
  });
  assert.equal(res.statusCode, 201);
  assert.deepEqual(meta.sends()[0].body.template.components, [
    { type: "header", parameters: [{ type: "text", text: "Data", parameter_name: "seance" }] },
    { type: "body", parameters: [{ type: "text", text: "Amel", parameter_name: "prenom" }, { type: "text", text: "3 mars", parameter_name: "date" }] },
    { type: "button", sub_type: "url", index: "1", parameters: [{ type: "text", text: "data-mars" }] },
  ]);
  assert.equal(res.body.message.text, "Séance Data\n\nBonjour Amel, rendez-vous le 3 mars.\n\n9antra.tn");
  assert.deepEqual(res.body.message.template.buttons, [
    { type: "quick_reply", text: "Merci", url: "" },
    { type: "url", text: "Planning", url: "https://9antra.tn/planning/data-mars" },
    { type: "phone_number", text: "Appeler", url: "" },
  ]);
});

test("a template counts in the rolling 24 h daily limit (and the news queue sees it)", async (t) => {
  const { db, meta, admin } = await setup(t, { students: [studentDoc()], env: { WA_DAILY_LIMIT: "1" } });
  await webhook(textIn(PHONE, "wamid.d.1", "Bonjour", ago(3 * 24 * HOUR)));
  const sentAt = ago(HOUR);
  await db.seed(WhatsAppMessage, { news: new ObjectId(), student: new ObjectId(), recipientPhone: "21698765432", status: "delivered", wamid: "wamid.news.1", sentAt });

  const capped = await sendTemplate(admin, PHONE, { name: "reponse_9antra", language: "fr", variables: { 1: "Amel", 2: "x" }, clientId: "client-cap-1" });
  assert.equal(capped.statusCode, 429);
  assert.equal(capped.body.code, "DAILY_LIMIT");
  assert.equal(new Date(capped.body.nextSlotAt).getTime(), sentAt.getTime() + 24 * HOUR);
  assert.equal(meta.sends().length, 0);

  process.env.WA_DAILY_LIMIT = "2";
  assert.equal((await sendTemplate(admin, PHONE, { name: "reponse_9antra", language: "fr", variables: { 1: "Amel", 2: "x" }, clientId: "client-cap-2" })).statusCode, 201);
  const usage = await getWhatsAppDailyUsage();
  assert.equal(usage.used, 2, "the template phone counts like a news recipient");
  assert.equal(usage.remaining, 0);
  // Même numéro déjà contacté dans la fenêtre : pas de nouvelle place nécessaire.
  assert.equal((await sendTemplate(admin, PHONE, { name: "reponse_9antra", language: "fr", variables: { 1: "Amel", 2: "y" }, clientId: "client-cap-3" })).statusCode, 201);
  // Les réponses libres ne comptent pas (service) : fenêtre ouverte par un nouveau message.
  await webhook(textIn(PHONE, "wamid.d.2", "Merci", ago(MINUTE)));
  assert.equal((await send(admin, PHONE, { text: "Avec plaisir", clientId: "client-cap-4" })).statusCode, 201);
  assert.equal((await getWhatsAppDailyUsage()).used, 2);
});

/* ── Parcours de désinscription dans le fil ──────────────────────────────── */

test("STOP from a student: the automatic Yes / No question is recorded in the thread; if Meta reports it failed, the stop is still applied", async (t) => {
  const student = studentDoc();
  const { db, meta } = await setup(t, { students: [student] });
  await webhook({ messages: [{ from: PHONE, id: "wamid.s.stop", timestamp: ts(ago(MINUTE)), type: "button", button: { text: "Arreter les messages", payload: "Arreter les messages" } }] });

  assert.equal(meta.sends()[0].body.type, "interactive");
  const [auto] = db.docs(WhatsAppOutgoing);
  assert.equal(auto.kind, "auto");
  assert.equal(auto.status, "sent");
  assert.equal(auto.wamid, "wamid.out.1");
  assert.deepEqual(auto.buttons.map((button) => button.title), ["Oui, arrêter", "Non, continuer"]);
  assert.equal(conversationOf(db, PHONE).lastMessage.kind, "auto");
  assert.equal(conversationOf(db, PHONE).unreadCount, 0);

  const messages = (await thread(PHONE)).body.messages;
  assert.deepEqual(messages.map((message) => [message.direction, message.kind]), [["in", "button"], ["out", "auto"]]);
  assert.equal(messages[0].consentReply, "opt_out");
  assert.deepEqual(messages[1].buttons, [{ title: "Oui, arrêter" }, { title: "Non, continuer" }]);
  assert.equal(messages[1].sentBy, null);

  await webhook(statusIn("wamid.out.1", "failed", new Date(Date.now() + 2000), [{ code: 131026, title: "undeliverable" }]));
  assert.equal(db.docs(WhatsAppOutgoing)[0].status, "failed");
  assert.equal(db.findOne(User, { _id: student._id }).whatsappOptIn, false, "the consent flow still handles the failed question");
  assert.equal(db.find(WhatsAppWebhookEvent, { status: { $ne: "processed" } }).length, 0);
});

/* ── Liste et fil ────────────────────────────────────────────────────────── */

test("list: sorted by last message, search by name (accents ignored) or digits, filters with counts, pagination", async (t) => {
  const amel = studentDoc({ name: "Amel Ben Salah" });
  const sarra = studentDoc({ name: "Sarra Khelifi", phone: "98 765 432" });
  const { admin } = await setup(t, { students: [amel, sarra] });
  await webhook(textIn(PHONE, "wamid.l.1", "Bonjour", ago(30 * MINUTE)));
  await webhook(textIn("21698765432", "wamid.l.2", "Salut", ago(20 * MINUTE)));
  await webhook(imageIn(UNKNOWN, "wamid.l.3", ago(10 * MINUTE)));

  const all = (await list()).body;
  assert.deepEqual(all.conversations.map((item) => item.phone), [UNKNOWN, "21698765432", PHONE]);
  assert.deepEqual(all.counts, { all: 3, unread: 3, unknown: 1, unsubscribed: 0 });
  assert.equal(all.unreadConversations, 3);
  assert.equal(all.conversations[0].lastMessage.kind, "media");
  assert.equal(all.conversations[1].student.name, "Sarra Khelifi");
  assert.equal(all.conversations[1].windowOpen, true);

  assert.deepEqual((await list({ q: "AMÉL" })).body.conversations.map((item) => item.phone), [PHONE]);
  assert.deepEqual((await list({ q: "+216 54 185" })).body.conversations.map((item) => item.phone), [UNKNOWN]);
  assert.deepEqual((await list({ q: "765 43" })).body.conversations.map((item) => item.phone), ["21698765432"]);
  assert.equal((await list({ q: "amel." })).body.total, 0, "regex syntax stays literal");

  await call(markWhatsAppConversationRead, { params: { phone: PHONE }, user: admin });
  assert.deepEqual((await list({ filter: "unread" })).body.conversations.map((item) => item.phone), [UNKNOWN, "21698765432"]);
  const page2 = (await list({ limit: "2", page: "2" })).body;
  assert.equal(page2.total, 3);
  assert.deepEqual(page2.conversations.map((item) => item.phone), [PHONE]);
  assert.equal((await list({ filter: "bogus" })).statusCode, 400);
});

test("thread: news received by the number appear with their buttons; news alone never create a conversation; pages never lose or repeat a message", async (t) => {
  const student = studentDoc();
  const { db, admin } = await setup(t, { students: [student] });
  const news = await db.seed(News, { title: "Rentrée 2027 : inscriptions ouvertes", excerpt: "x", category: "c", image: "x", status: "published" });
  await db.seed(WhatsAppMessage, [
    { news: news._id, student: student._id, recipientPhone: PHONE, status: "read", wamid: "wamid.news.r", sentAt: ago(3 * HOUR), statusUpdatedAt: ago(2 * HOUR) },
    { news: new ObjectId(), student: student._id, recipientPhone: PHONE, status: "pending" },
  ]);
  assert.equal((await list()).body.total, 0, "a news broadcast alone does not create a conversation");

  // Cinq messages, dont deux dans la même seconde (horodatage Meta).
  const sameSecond = ago(50 * MINUTE);
  await webhook(textIn(PHONE, "wamid.p.1", "un", ago(60 * MINUTE)));
  await webhook(textIn(PHONE, "wamid.p.2", "deux", sameSecond));
  await webhook(textIn(PHONE, "wamid.p.3", "trois", sameSecond));
  await webhook(textIn(PHONE, "wamid.p.4", "quatre", ago(40 * MINUTE)));
  await send(admin, PHONE, { text: "cinq", clientId: "client-page-5" });

  const latest = (await thread(PHONE, { limit: "2" })).body;
  assert.equal(latest.hasMore, true);
  assert.deepEqual(latest.messages.map((message) => message.text), ["quatre", "cinq"]);
  const middle = (await thread(PHONE, { limit: "2", before: new Date(latest.messages[0].at).toISOString() })).body;
  assert.deepEqual(middle.messages.map((message) => message.text), ["deux", "trois"]);
  const oldest = (await thread(PHONE, { limit: "2", before: new Date(middle.messages[0].at).toISOString() })).body;
  assert.equal(oldest.hasMore, false);
  assert.equal(oldest.messages.length, 2);
  const [newsBubble, first] = oldest.messages;
  assert.equal(first.text, "un");
  assert.equal(newsBubble.kind, "news");
  assert.equal(newsBubble.status, "read");
  assert.equal(newsBubble.text, `Rentrée 2027 : inscriptions ouvertes\nhttps://9antra.tn/blog/${news._id}`);
  assert.deepEqual(newsBubble.template, {
    name: "actualite_9antra",
    buttons: [
      { type: "quick_reply", text: "Arreter les messages", url: "" },
      { type: "url", text: "Voir l'actualité", url: `https://9antra.tn/blog/${news._id}` },
    ],
  });
  const ids = [...latest.messages, ...middle.messages, ...oldest.messages].map((message) => message.id);
  assert.equal(new Set(ids).size, 6);
  assert.equal(ids.filter((id) => id.startsWith("news:")).length, 1, "pending news never shown");
});

test("thread 'since': returns new messages and status changes with the server time", async (t) => {
  const { db, admin } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.since.1", "Bonjour", ago(10 * MINUTE)));
  await send(admin, PHONE, { text: "Réponse", clientId: "client-since-1" });
  const start = (await thread(PHONE)).body;
  assert.equal(start.messages.length, 2);

  const first = (await thread(PHONE, { since: new Date(Date.now() - 60 * MINUTE).toISOString() })).body;
  assert.ok(first.serverTime instanceof Date);
  assert.equal(first.messages.length, 2);
  const since = new Date(first.serverTime.getTime() + 1).toISOString();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await webhook(statusIn(db.docs(WhatsAppOutgoing)[0].wamid, "delivered", new Date()));
  await webhook(textIn(PHONE, "wamid.since.2", "Merci", ago(MINUTE)));
  const changes = (await thread(PHONE, { since })).body;
  // Triés par date du message (« Merci » a été écrit avant la réponse, livré après).
  assert.deepEqual(changes.messages.map((message) => [message.text, message.status]), [["Merci", null], ["Réponse", "delivered"]]);
  assert.equal((await thread(PHONE, { since: "pas une date" })).statusCode, 400);
});

test("student search for linking: name without accents, e-mail, or phone digits whatever the stored format", async (t) => {
  const { admin } = await setup(t, {
    students: [
      studentDoc({ name: "Émilie Gharbi", email: "emilie@x.tn", phone: "+216 23 456 789" }),
      studentDoc({ name: "Karim Ayari", email: "karim@x.tn", phone: "50111222" }),
    ],
  });
  const search = async (q) => (await call(searchWhatsAppStudents, { query: { q }, user: admin })).body.students.map((student) => student.name);
  assert.deepEqual(await search("emilie"), ["Émilie Gharbi"]);
  assert.deepEqual(await search("KARIM@X"), ["Karim Ayari"]);
  assert.deepEqual(await search("23 456"), ["Émilie Gharbi"]);
  assert.deepEqual(await search("+216 50 111"), ["Karim Ayari"]);
  assert.deepEqual(await search("e"), [], "at least 2 characters");
  const [first] = (await call(searchWhatsAppStudents, { query: { q: "karim" }, user: admin })).body.students;
  assert.deepEqual(Object.keys(first).sort(), ["_id", "email", "name", "phone"]);
});

/* ── Corrections de la review ────────────────────────────────────────────── */

test("a typed 'oui' / 'non' that the consent flow ignores (no pending request, or unknown number) is an ordinary unread message with a bell notification", async (t) => {
  const { db } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.yes.1", "Oui"));
  assert.equal(db.findOne(WhatsAppIncoming, { wamid: "wamid.yes.1" }).consentOutcome, "ignored");
  assert.equal(conversationOf(db, PHONE).unreadCount, 1);
  assert.equal(db.docs(Notification).length, 1);

  await webhook(textIn(UNKNOWN, "wamid.yes.2", "non"));
  assert.equal(db.findOne(WhatsAppIncoming, { wamid: "wamid.yes.2" }).consentOutcome, "unknown_number");
  assert.equal(conversationOf(db, UNKNOWN).unreadCount, 1);
  assert.equal(conversationOf(db, UNKNOWN).optedOutAt, null, "a typed 'non' is not a STOP");
  assert.equal(db.docs(Notification).length, 2);
});

test("inbox recording runs after the consent flow; if it fails the webhook is retried and the message is counted once, without a second consent reply", async (t) => {
  const student = studentDoc();
  const { db, meta } = await setup(t, { students: [student] });
  const fake = WhatsAppConversation.findOneAndUpdate;
  let failures = 1;
  t.mock.method(WhatsAppConversation, "findOneAndUpdate", function failOnce(filter, ...rest) {
    if (filter?.recentIncomingWamids && failures > 0) {
      failures -= 1;
      throw Object.assign(new Error("connection lost"), { code: "ECONNRESET" });
    }
    return fake.call(this, filter, ...rest);
  });

  await webhook({ messages: [{ from: PHONE, id: "wamid.retry.stop", timestamp: ts(ago(2 * MINUTE)), type: "button", button: { text: "Arreter les messages", payload: "Arreter les messages" } }] });
  await webhook(textIn(PHONE, "wamid.retry.1", "Bonjour", ago(MINUTE)));
  const pending = db.find(WhatsAppWebhookEvent, { status: "pending" });
  assert.equal(pending.length, 1, "the failed event is scheduled again");
  assert.equal(db.findOne(WhatsAppIncoming, { wamid: "wamid.retry.stop" }).inboxRecordedAt, null);
  assert.equal(meta.sends().length, 1, "consent question asked once");

  pending[0].nextAttemptAt = new Date(0);
  await processWhatsAppWebhookJobs();
  assert.equal(db.find(WhatsAppWebhookEvent, { status: { $ne: "processed" } }).length, 0);
  assert.equal(meta.sends().length, 1, "the retry does not ask again");
  assert.ok(db.findOne(WhatsAppIncoming, { wamid: "wamid.retry.stop" }).inboxRecordedAt instanceof Date);
  const conversation = conversationOf(db, PHONE);
  assert.equal(conversation.unreadCount, 1, "only 'Bonjour' counts (the STOP click never does)");
  assert.equal(conversation.lastIncomingAt.getTime(), Math.floor(ago(MINUTE).getTime() / 1000) * 1000);
  assert.equal(db.docs(Notification).length, 1);

  // Rejeu complet (autre corps brut) : rien ne change.
  await webhook(textIn(PHONE, "wamid.retry.1", "Bonjour", ago(MINUTE)));
  assert.equal(conversationOf(db, PHONE).unreadCount, 1);
  assert.equal(db.docs(Notification).length, 1);
});

test("an unknown number's STOP blocks templates even when its conversation did not exist yet when the consent flow ran", async (t) => {
  const { db, admin } = await setup(t);
  await webhook({ messages: [{ from: UNKNOWN, id: "wamid.u.stop", timestamp: ts(ago(MINUTE)), type: "text", text: { body: "STOP" } }] });
  const conversation = conversationOf(db, UNKNOWN);
  assert.ok(conversation.optedOutAt instanceof Date);
  assert.equal(conversation.unreadCount, 0, "a STOP is a consent action, not an unread message");
  const res = await sendTemplate(admin, UNKNOWN, { name: "reponse_9antra", language: "fr", variables: { 1: "x", 2: "y" }, clientId: "client-u-stop" });
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.reason, "opted_out");
});

test("thread pages: messages of the same second at the edge of a page never hide older ones (hasMore kept)", async (t) => {
  const { db } = await setup(t, { students: [studentDoc()] });
  const sameSecond = ago(50 * MINUTE);
  await webhook(textIn(PHONE, "wamid.e.1", "ancien", ago(60 * MINUTE)));
  await webhook(textIn(PHONE, "wamid.e.2", "a", sameSecond));
  await webhook(textIn(PHONE, "wamid.e.3", "b", sameSecond));
  await webhook(textIn(PHONE, "wamid.e.4", "c", sameSecond));
  assert.equal(db.docs(WhatsAppIncoming).length, 4);

  const latest = (await thread(PHONE, { limit: "2" })).body;
  assert.deepEqual(latest.messages.map((message) => message.text).sort(), ["a", "b", "c"]);
  assert.equal(latest.hasMore, true);
  const older = (await thread(PHONE, { limit: "2", before: new Date(latest.messages[0].at).toISOString() })).body;
  assert.deepEqual(older.messages.map((message) => message.text), ["ancien"]);
  assert.equal(older.hasMore, false);
});

test("a send whose Meta answer has no message id is failed and uncertain (never resent)", async (t) => {
  const { db, meta, admin } = await setup(t, { students: [studentDoc()] });
  await webhook(textIn(PHONE, "wamid.noid.1", "Bonjour"));
  meta.respond = (request) => (request.body?.type === "text" ? { status: 200, body: { messages: [] } } : null);
  const res = await send(admin, PHONE, { text: "Reçu ?", clientId: "client-noid" });
  assert.equal(res.body.message.status, "failed");
  assert.equal(res.body.message.errorCode, "WHATSAPP_MESSAGE_ID_MISSING");
  assert.equal(res.body.message.uncertain, true);
  assert.equal(db.docs(WhatsAppOutgoing)[0].uncertain, true);
});

test("news sent before sentAt existed (sentAt null) still appear in the thread", async (t) => {
  const student = studentDoc();
  const { db } = await setup(t, { students: [student] });
  const news = await db.seed(News, { title: "Ancienne actualité", excerpt: "x", category: "c", image: "x", status: "published" });
  await db.seed(WhatsAppMessage, { news: news._id, student: student._id, recipientPhone: PHONE, status: "delivered", wamid: "wamid.news.legacy", sentAt: null, statusUpdatedAt: ago(2 * HOUR) });
  await webhook(textIn(PHONE, "wamid.legacy.1", "Bonjour", ago(HOUR)));

  const { messages, hasMore } = (await thread(PHONE)).body;
  assert.deepEqual(messages.map((message) => message.kind), ["news", "text"]);
  assert.equal(messages[0].status, "delivered");
  assert.equal(hasMore, false);
  const page = (await thread(PHONE, { before: new Date(messages[1].at).toISOString() })).body;
  assert.deepEqual(page.messages.map((message) => message.kind), ["news"]);
});

test("daily limit: news and templates still being sent hold their place, so two sends never take the same last place", async (t) => {
  const { db, meta, admin } = await setup(t, { students: [studentDoc()], env: { WA_DAILY_LIMIT: "1" } });
  await webhook(textIn(PHONE, "wamid.inflight.1", "Bonjour", ago(3 * 24 * HOUR)));
  const inFlightNews = await db.seed(WhatsAppMessage, { news: new ObjectId(), student: new ObjectId(), recipientPhone: "21698765432", status: "sending", sendStartedAt: new Date() });

  const body = { name: "reponse_9antra", language: "fr", variables: { 1: "Amel", 2: "x" } };
  const blocked = await sendTemplate(admin, PHONE, { ...body, clientId: "client-inflight-1" });
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.body.code, "DAILY_LIMIT");
  assert.equal(meta.sends().length, 0);
  assert.equal(db.docs(WhatsAppOutgoing).length, 0, "nothing left behind");

  // Modèle enregistré juste avant (autre numéro, encore en cours d'envoi).
  db.docs(WhatsAppMessage).splice(db.docs(WhatsAppMessage).indexOf(inFlightNews), 1);
  await db.seed(WhatsAppOutgoing, { phone: "21698765432", kind: "template", status: "sending", sendStartedAt: new Date(), clientId: "other-admin", text: "x" });
  assert.equal((await sendTemplate(admin, PHONE, { ...body, clientId: "client-inflight-2" })).statusCode, 429);
  assert.equal(meta.sends().length, 0);

  db.docs(WhatsAppOutgoing).splice(0, db.docs(WhatsAppOutgoing).length);
  assert.equal((await sendTemplate(admin, PHONE, { ...body, clientId: "client-inflight-3" })).statusCode, 201);
});

test("opening a thread refreshes the matched student and the 24 h window", async (t) => {
  const { db } = await setup(t);
  await webhook(textIn(UNKNOWN, "wamid.refresh.1", "Bonjour", ago(30 * HOUR)));
  assert.equal((await thread(UNKNOWN)).body.conversation.student, null);
  await db.seed(User, studentDoc({ name: "Nour Trabelsi", phone: "54 185 084" }));
  // Message enregistré sans passer par la messagerie (ancienne version) : la fenêtre suit.
  await db.seed(WhatsAppIncoming, { wamid: "wamid.refresh.2", phone: UNKNOWN, messageType: "text", text: "Encore moi", receivedAt: ago(HOUR) });

  const { conversation } = (await thread(UNKNOWN)).body;
  assert.equal(conversation.student.name, "Nour Trabelsi");
  assert.equal(conversation.windowOpen, true);
});

test("the student's consent sheet gives the number of their conversation, or null when there is none (news alone never create one)", async (t) => {
  const wrote = studentDoc({ whatsappOptIn: false, whatsappOptOutAt: ago(HOUR) });
  const newsOnly = studentDoc({ name: "Nour Trabelsi", phone: "+216 50 111 222" });
  const linked = studentDoc({ name: "Karim Jaziri", phone: "+216 98 765 432" });
  const { admin } = await setup(t, { students: [wrote, newsOnly, linked] });
  await webhook(textIn(PHONE, "wamid.in.sheet", "Bonjour"));
  await webhook(textIn(UNKNOWN, "wamid.in.sheet.unknown", "Bonjour"));
  const sheet = (student) => call(getWhatsAppStudentConsent, { params: { id: String(student._id) } });

  assert.equal((await sheet(wrote)).body.conversationPhone, PHONE);
  assert.equal((await sheet(newsOnly)).body.conversationPhone, null);
  assert.equal((await sheet(linked)).body.conversationPhone, null);

  // Numéro inconnu lié à la main : la conversation est celle de l'étudiant choisi.
  await call(linkWhatsAppConversation, { params: { phone: UNKNOWN }, body: { studentId: String(linked._id) }, user: admin });
  assert.equal((await sheet(linked)).body.conversationPhone, UNKNOWN);

  // Même forme après un réabonnement, l'historique et le statut restent en place.
  const done = await call(resubscribeWhatsAppStudent, { params: { id: String(wrote._id) }, body: { confirmStudentRequest: true }, user: admin });
  assert.equal(done.body.conversationPhone, PHONE);
  assert.equal(done.body.student.status, "subscribed");
  assert.equal(done.body.history[0].action, "resubscribed");

  // Conversation liée à quelqu'un d'autre : elle ne s'ouvre plus depuis la fiche du premier.
  await call(linkWhatsAppConversation, { params: { phone: PHONE }, body: { studentId: String(newsOnly._id) }, user: admin });
  assert.equal((await sheet(wrote)).body.conversationPhone, null);
  assert.equal((await sheet(newsOnly)).body.conversationPhone, PHONE);
});

test("the consent sheet follows the student's current number, even if the conversation was not opened since", async (t) => {
  const amel = studentDoc();
  const late = studentDoc({ name: "Nour Trabelsi", phone: "+216 50 111 222" });
  const { db } = await setup(t, { students: [amel, late] });
  await webhook(textIn(PHONE, "wamid.in.moved", "Bonjour"));
  await webhook(textIn(UNKNOWN, "wamid.in.late", "Bonjour"));
  const sheet = (student) => call(getWhatsAppStudentConsent, { params: { id: String(student._id) } });
  const stored = (student) => db.docs(User).find((doc) => String(doc._id) === String(student._id));
  assert.equal((await sheet(amel)).body.conversationPhone, PHONE);

  // Amel change de numéro et Nour reprend l'ancien : la conversation est la sienne.
  stored(amel).phone = "+216 98 000 111";
  stored(late).phone = "+216 22 345 678";
  assert.equal((await sheet(amel)).body.conversationPhone, null);
  assert.equal((await sheet(late)).body.conversationPhone, PHONE);

  // Numéro ajouté au compte après le premier message.
  stored(amel).phone = "+216 54 185 084";
  assert.equal((await sheet(amel)).body.conversationPhone, UNKNOWN);
});

test("a retry reports the failures left on the server, whatever the reason", async (t) => {
  const { db } = await setup(t, { students: [] });
  const news = new ObjectId();
  const failed = (errorCode, fields = {}) => ({ news, student: new ObjectId(), recipientPhone: PHONE, status: "failed", errorCode, attempts: 1, ...fields });
  await db.seed(WhatsAppMessage, [
    failed("131000"),
    failed("TIMEOUT"),
    failed("131026", { wamid: "wamid.refused.1" }),
    { ...failed("131000"), news: new ObjectId() },
  ]);
  assert.deepEqual(await requeueFailedWhatsAppMessages(news), { requeued: 1, uncertain: 1, failed: 2 });
});
