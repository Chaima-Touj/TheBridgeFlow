import assert from "node:assert/strict";
import test from "node:test";
import {
  AVATAR_TONES,
  CLIENT_ID_PATTERN,
  appendConversations,
  avatarTone,
  calendarDayDiff,
  cleanTemplateValue,
  conversationTag,
  dayKind,
  durationLabel,
  durationParts,
  failureLabelKey,
  formatClock,
  formatDayDate,
  groupMessagesByDay,
  initialTemplateValues,
  initials,
  insertText,
  latestMessageTime,
  listTimeLabel,
  mergeConversationLists,
  mergeMessages,
  newClientId,
  nextPageNumber,
  normalizeInboxFilter,
  normalizeInboxPhone,
  normalizeWhatsAppTab,
  placeholderTokens,
  renderTemplate,
  replaceConversation,
  sendFailure,
  sinceFrom,
  sortMessages,
  splitLinks,
  statusRank,
  templateSendError,
  templateValidation,
  tickState,
  variableToken,
  windowDot,
  windowInfo,
  windowProgress,
  withGroupFlags,
} from "./inboxUtils.js";

// « Maintenant » fixe, en heure locale : les tests ne dépendent pas du fuseau de la machine.
const NOW = new Date(2026, 11, 25, 15, 0, 0);
const at = (...parts) => new Date(...parts).toISOString();

test("reads the tab, the filter and the selected phone from the URL safely", () => {
  assert.equal(normalizeWhatsAppTab("campaigns"), "campaigns");
  assert.equal(normalizeWhatsAppTab("optouts"), "optouts");
  assert.equal(normalizeWhatsAppTab("whatever"), "conversations");
  assert.equal(normalizeWhatsAppTab(null), "conversations");
  assert.equal(normalizeInboxFilter("unknown"), "unknown");
  assert.equal(normalizeInboxFilter("x"), "all");
  assert.equal(normalizeInboxPhone("21654185084"), "21654185084");
  assert.equal(normalizeInboxPhone("+21654185084"), "");
  assert.equal(normalizeInboxPhone("2165418508"), "");
  assert.equal(normalizeInboxPhone(null), "");
});

test("initials use the first letters of the first two words", () => {
  assert.equal(initials("Amel Ben Salah"), "AB");
  assert.equal(initials("youssef   mejri"), "YM");
  assert.equal(initials("Amel"), "A");
  assert.equal(initials("  "), "");
  assert.equal(initials(null), "");
  assert.equal(initials("Élodie d'Arc"), "ÉD");
  assert.equal(initials("سارة خليفي"), "سخ");
});

test("avatar tone is stable for a name and stays in range", () => {
  const first = avatarTone("Amel Ben Salah");
  assert.equal(avatarTone("Amel Ben Salah"), first);
  assert.ok(Number.isInteger(first) && first >= 0 && first < AVATAR_TONES);
  const tones = new Set(["Amel Ben Salah", "Youssef Mejri", "Nour Trabelsi", "Sarra Khelifi", "Mehdi Gharbi", "سارة خليفي"].map(avatarTone));
  assert.ok(tones.size > 1, "different names should not all share one tone");
  assert.equal(avatarTone(""), 0);
  assert.equal(avatarTone(null), 0);
});

test("day separators: today, yesterday, then the full date", () => {
  assert.equal(calendarDayDiff(at(2026, 11, 25, 0, 5), NOW), 0);
  assert.equal(dayKind(at(2026, 11, 25, 8, 0), NOW), "today");
  assert.equal(dayKind(at(2026, 11, 24, 23, 59), NOW), "yesterday");
  assert.equal(dayKind(at(2026, 11, 22, 10, 12), NOW), "date");
  assert.equal(formatDayDate(at(2026, 11, 21, 10, 12), "fr", NOW), "Lundi 21 décembre");
  assert.equal(formatDayDate(at(2026, 11, 21, 10, 12), "en", NOW), "Monday 21 December");
  assert.equal(formatDayDate(at(2025, 11, 22, 10, 12), "fr", NOW), "Lundi 22 décembre 2025");
  assert.match(formatDayDate(at(2026, 11, 22, 10, 12), "ar", NOW), /22/);
  assert.equal(formatDayDate("not a date", "fr", NOW), "");
});

test("groups messages by local day with one separator per day", () => {
  const messages = [
    { id: "in:1", at: at(2026, 11, 24, 18, 2) },
    { id: "in:2", at: at(2026, 11, 25, 14, 20) },
    { id: "out:3", at: at(2026, 11, 25, 14, 26) },
  ];
  const items = groupMessagesByDay(messages);
  assert.deepEqual(items.map((item) => item.type), ["day", "message", "day", "message", "message"]);
  assert.equal(dayKind(items[0].at, NOW), "yesterday");
  assert.equal(dayKind(items[2].at, NOW), "today");
  assert.deepEqual(groupMessagesByDay([]), []);
});

test("list time: HH:mm today, yesterday, weekday this week, dd/MM otherwise", () => {
  assert.deepEqual(listTimeLabel(at(2026, 11, 25, 14, 32), NOW, "fr"), { kind: "time", text: "14:32" });
  assert.deepEqual(listTimeLabel(at(2026, 11, 25, 9, 5), NOW, "ar"), { kind: "time", text: "09:05" });
  assert.equal(listTimeLabel(at(2026, 11, 24, 23, 0), NOW, "fr").kind, "yesterday");
  assert.deepEqual(listTimeLabel(at(2026, 11, 21, 11, 47), NOW, "fr"), { kind: "weekday", text: "Lun." });
  assert.deepEqual(listTimeLabel(at(2026, 11, 21, 11, 47), NOW, "en"), { kind: "weekday", text: "Mon" });
  assert.deepEqual(listTimeLabel(at(2026, 11, 18, 9, 0), NOW, "fr"), { kind: "date", text: "18/12" });
  assert.deepEqual(listTimeLabel(at(2025, 11, 20, 9, 0), NOW, "fr"), { kind: "date", text: "20/12/25" });
  assert.deepEqual(listTimeLabel(null, NOW, "fr"), { kind: "none", text: "" });
  assert.equal(formatClock(at(2026, 11, 25, 7, 3), "en"), "07:03");
});

test("24 h window: open with the time left, closing soon under one hour, then closed", () => {
  const lastIncoming = new Date(NOW.getTime() - (19 * 60 * 1000)); // il y a 19 min
  const open = windowInfo({ lastIncomingAt: lastIncoming.toISOString(), windowExpiresAt: new Date(lastIncoming.getTime() + 86_400_000).toISOString() }, NOW);
  assert.equal(open.open, true);
  assert.equal(open.closingSoon, false);
  assert.deepEqual(durationLabel(open.remainingMs), { key: "hoursMinutes", values: { hours: 23, minutes: 40 } });

  // windowExpiresAt absent : calculé depuis le dernier message reçu.
  const derived = windowInfo({ lastIncomingAt: lastIncoming.toISOString() }, NOW);
  assert.equal(derived.remainingMs, open.remainingMs);

  const soon = windowInfo({ windowExpiresAt: new Date(NOW.getTime() + 42 * 60_000).toISOString() }, NOW);
  assert.equal(soon.open, true);
  assert.equal(soon.closingSoon, true);
  assert.deepEqual(durationLabel(soon.remainingMs), { key: "minutes", values: { count: 41 } });

  // Marge de sécurité de 60 s, comme le serveur.
  const margin = windowInfo({ windowExpiresAt: new Date(NOW.getTime() + 30_000).toISOString() }, NOW);
  assert.equal(margin.open, false);
  assert.deepEqual(durationLabel(margin.closedForMs, "since"), { key: "lessThanMinute", values: {} });

  const closed = windowInfo({ windowExpiresAt: new Date(NOW.getTime() - 26 * 3_600_000).toISOString() }, NOW);
  assert.equal(closed.open, false);
  assert.equal(closed.neverOpened, false);
  assert.deepEqual(durationLabel(closed.closedForMs, "since"), { key: "days", values: { count: 1 } });
  assert.deepEqual(durationLabel(3 * 3_600_000 + 5 * 60_000, "since"), { key: "hours", values: { count: 3 } });

  const never = windowInfo({ lastIncomingAt: null, windowExpiresAt: null }, NOW);
  assert.equal(never.open, false);
  assert.equal(never.neverOpened, true);
});

test("duration parts are floored to the minute", () => {
  assert.deepEqual(durationParts(0), { days: 0, hours: 0, minutes: 0 });
  assert.deepEqual(durationParts(59_999), { days: 0, hours: 0, minutes: 0 });
  assert.deepEqual(durationParts(25 * 3_600_000 + 61_000), { days: 1, hours: 1, minutes: 1 });
  assert.deepEqual(durationLabel(30_000), { key: "lessThanMinute", values: {} });
  assert.deepEqual(durationLabel(-5), { key: "lessThanMinute", values: {} });
});

test("tick state follows the message status, only for sent messages", () => {
  assert.equal(tickState({ direction: "out", status: "sending" }), "sending");
  assert.equal(tickState({ direction: "out", status: "sent" }), "sent");
  assert.equal(tickState({ direction: "out", status: "delivered" }), "delivered");
  assert.equal(tickState({ direction: "out", status: "read" }), "read");
  assert.equal(tickState({ direction: "out", status: "failed" }), "failed");
  assert.equal(tickState({ direction: "out", status: null }), "sent");
  assert.equal(tickState({ direction: "in", status: null }), null);
  assert.equal(tickState(null), null);
  assert.ok(statusRank("read") > statusRank("delivered"));
  assert.ok(statusRank("delivered") > statusRank("failed"));
  assert.ok(statusRank("failed") > statusRank("sent"));
  assert.equal(statusRank("weird"), -1);
});

test("optimistic bubble is replaced by the server message with the same clientId, without duplicates", () => {
  const local = { id: "local:abc12345", clientId: "abc12345", direction: "out", status: "sending", text: "Bonjour", at: at(2026, 11, 25, 14, 36, 1) };
  const incoming = { id: "in:wamid.1", direction: "in", text: "Merci", at: at(2026, 11, 25, 14, 32) };
  let messages = mergeMessages([incoming], [local]);
  assert.deepEqual(messages.map((message) => message.id), ["in:wamid.1", "local:abc12345"]);

  const server = { id: "out:65f0", clientId: "abc12345", direction: "out", status: "sent", text: "Bonjour", at: at(2026, 11, 25, 14, 36) };
  messages = mergeMessages(messages, [server]);
  assert.deepEqual(messages.map((message) => message.id), ["in:wamid.1", "out:65f0"]);

  // La même réponse reçue deux fois (POST + polling) : toujours un seul message.
  messages = mergeMessages(messages, [server, { ...server }]);
  assert.equal(messages.length, 2);

  // Une bulle locale n'est jamais réajoutée quand le serveur a déjà ce clientId (ex. « Réessayer » tardif).
  messages = mergeMessages(messages, [{ ...local, status: "failed" }]);
  assert.deepEqual(messages.map((message) => message.id), ["in:wamid.1", "out:65f0"]);
});

test("statuses never move backwards, even when responses arrive out of order", () => {
  const read = { id: "out:1", direction: "out", status: "read", at: at(2026, 11, 25, 14, 26) };
  let messages = mergeMessages([read], [{ ...read, status: "delivered" }]);
  assert.equal(messages[0].status, "read");
  messages = mergeMessages(messages, [{ ...read, status: "failed", errorCode: "131047" }]);
  assert.equal(messages[0].status, "read");
  messages = mergeMessages([{ ...read, status: "sent" }], [{ ...read, status: "failed", errorCode: "131047" }]);
  assert.equal(messages[0].status, "failed");
  messages = mergeMessages(messages, [{ ...read, status: "sent" }]);
  assert.equal(messages[0].status, "failed");
});

test("messages are ordered by date, then by id, and old unknown updates stay out of a partial history", () => {
  const sorted = sortMessages([
    { id: "out:b", at: at(2026, 11, 25, 10, 0) },
    { id: "in:a", at: at(2026, 11, 25, 10, 0) },
    { id: "in:c", at: at(2026, 11, 24, 10, 0) },
  ]);
  assert.deepEqual(sorted.map((message) => message.id), ["in:c", "in:a", "out:b"]);

  const loaded = [{ id: "in:new", at: at(2026, 11, 25, 9, 0) }];
  const oldUpdate = { id: "out:old", direction: "out", status: "read", at: at(2026, 11, 20, 9, 0) };
  assert.deepEqual(mergeMessages(loaded, [oldUpdate], { floorAt: loaded[0].at }).map((m) => m.id), ["in:new"]);
  assert.deepEqual(mergeMessages(loaded, [oldUpdate]).map((m) => m.id), ["out:old", "in:new"]);
});

test("first 'since' starts from the latest known change, then from serverTime minus 5 s", () => {
  const messages = [
    { id: "out:1", at: at(2026, 11, 25, 14, 26), statusAt: at(2026, 11, 25, 14, 40) },
    { id: "in:2", at: at(2026, 11, 25, 14, 32) },
    { id: "local:x", at: at(2026, 11, 25, 16, 0) },
  ];
  assert.equal(latestMessageTime(messages), at(2026, 11, 25, 14, 40));
  assert.equal(latestMessageTime([], null), new Date(0).toISOString());
  assert.equal(sinceFrom("2026-12-25T14:00:10.000Z"), "2026-12-25T14:00:05.000Z");
  assert.equal(sinceFrom(null), null);
});

test("client ids match the server pattern", () => {
  assert.match(newClientId(), CLIENT_ID_PATTERN);
  assert.match(newClientId({ getRandomValues: (bytes) => bytes.fill(171) }), CLIENT_ID_PATTERN);
  assert.match(newClientId({}), CLIENT_ID_PATTERN);
  assert.notEqual(newClientId(), newClientId());
});

test("conversation list refresh keeps loaded pages without duplicates or stale entries", () => {
  const conv = (phone, hour, extra = {}) => ({ phone, lastMessageAt: at(2026, 11, 25, hour, 0), ...extra });
  const previous = [conv("21600000005", 14), conv("21600000004", 13), conv("21600000003", 12), conv("21600000002", 11), conv("21600000001", 10)];
  // Première page fraîche : 01 est remonté en tête, 04 ne correspond plus au filtre.
  const fresh = [conv("21600000001", 15, { unreadCount: 1 }), conv("21600000005", 14), conv("21600000003", 12)];
  const merged = mergeConversationLists(previous, fresh);
  assert.deepEqual(merged.map((c) => c.phone), ["21600000001", "21600000005", "21600000003", "21600000002"]);
  assert.equal(merged[0].unreadCount, 1);
  assert.deepEqual(mergeConversationLists(previous, fresh, { complete: true }).map((c) => c.phone), ["21600000001", "21600000005", "21600000003"]);

  const appended = appendConversations(merged, [conv("21600000002", 11), conv("21600000000", 9)]);
  assert.deepEqual(appended.map((c) => c.phone), ["21600000001", "21600000005", "21600000003", "21600000002", "21600000000"]);

  const replaced = replaceConversation(appended, { phone: "21600000000", lastMessageAt: at(2026, 11, 25, 16, 0), unreadCount: 0 });
  assert.equal(replaced[0].phone, "21600000000");
  assert.equal(replaceConversation(appended, { phone: "21699999999" }), appended);

  assert.equal(nextPageNumber(0), 1);
  assert.equal(nextPageNumber(30), 2);
  assert.equal(nextPageNumber(31), 2);
  assert.equal(nextPageNumber(59), 2);
});

test("conversation tag shows pending, unsubscribed or unknown", () => {
  assert.equal(conversationTag({ student: null }), "unknown");
  assert.equal(conversationTag({ student: null, optedOut: true }), "unsubscribed");
  assert.equal(conversationTag({ student: { consentStatus: "pending" } }), "pending");
  assert.equal(conversationTag({ student: { consentStatus: "unsubscribed" } }), "unsubscribed");
  assert.equal(conversationTag({ student: { consentStatus: "subscribed" } }), null);
});

test("links in message text become clickable parts (http and https only)", () => {
  assert.deepEqual(splitLinks("Voir https://9antra.tn/actualites/rentree-2027."), [
    { type: "text", value: "Voir " },
    { type: "link", value: "https://9antra.tn/actualites/rentree-2027", href: "https://9antra.tn/actualites/rentree-2027" },
    { type: "text", value: "." },
  ]);
  assert.deepEqual(splitLinks("javascript:alert(1)"), [{ type: "text", value: "javascript:alert(1)" }]);
  assert.deepEqual(splitLinks(""), []);
});

test("failure labels and HTTP errors of a free reply", () => {
  assert.equal(failureLabelKey("131047"), "windowClosed");
  assert.equal(failureLabelKey("WINDOW_CLOSED"), "windowClosed");
  assert.equal(failureLabelKey("SEND_INTERRUPTED"), "interrupted");
  assert.equal(failureLabelKey("SENDING_DISABLED"), "sendingDisabled");
  assert.equal(failureLabelKey(""), "unknown");

  assert.deepEqual(sendFailure(new Error("Network Error")), { code: "NETWORK", retry: true, windowClosed: false, disabled: false });
  assert.equal(sendFailure({ response: { status: 409, data: { code: "WINDOW_CLOSED" } } }).windowClosed, true);
  assert.equal(sendFailure({ response: { status: 409, data: { code: "WINDOW_CLOSED" } } }).retry, false);
  assert.equal(sendFailure({ response: { status: 503, data: { code: "SENDING_DISABLED" } } }).disabled, true);
  assert.equal(sendFailure({ response: { status: 400, data: { code: "TEXT_INVALID" } } }).code, "TEXT_INVALID");
  assert.equal(sendFailure({ response: { status: 502, data: {} } }).retry, true);
});

test("template errors are mapped to readable keys", () => {
  assert.equal(templateSendError({ response: { status: 403, data: { code: "RECIPIENT_UNSUBSCRIBED" } } }).key, "recipientUnsubscribed");
  assert.deepEqual(templateSendError({ response: { status: 429, data: { code: "DAILY_LIMIT", nextSlotAt: "2026-12-26T09:00:00.000Z" } } }).values, { date: "2026-12-26T09:00:00.000Z" });
  assert.deepEqual(templateSendError({ response: { status: 400, data: { code: "VARIABLES_INVALID", missing: ["body.2"] } } }).missing, ["body.2"]);
  assert.equal(templateSendError({ response: { status: 400, data: { code: "TEMPLATE_NOT_ALLOWED" } } }).key, "templateNotAllowed");
  assert.equal(templateSendError(new Error("offline")).definitive, false);
});

const REPONSE = {
  name: "reponse_9antra",
  language: "fr",
  category: "UTILITY",
  parameterFormat: "POSITIONAL",
  header: null,
  body: "Bonjour {{1}}, l'équipe 9antra.tn a répondu à votre message : {{2}}\n\nRépondez directement à ce message pour poursuivre l'échange.",
  footer: "",
  buttons: [],
  variables: [{ key: "body.1", component: "body", example: "Amel" }, { key: "body.2", component: "body" }],
  supported: true,
};

test("template variables are matched to their placeholder, whatever the key format", () => {
  assert.deepEqual(placeholderTokens(REPONSE.body), ["1", "2"]);
  assert.equal(variableToken(REPONSE, REPONSE.variables[1]), "2");
  const plainKeys = { ...REPONSE, variables: [{ key: "1", component: "body" }, { key: "2", component: "body" }] };
  assert.equal(variableToken(plainKeys, plainKeys.variables[0]), "1");
  const named = {
    name: "rappel",
    parameterFormat: "NAMED",
    header: { format: "TEXT", text: "Rappel pour {{prenom}}" },
    body: "Votre séance {{seance}} commence à {{heure}}.",
    buttons: [{ type: "URL", text: "Voir", url: "https://9antra.tn/s/{{1}}", hasVariable: true }],
    variables: [
      { key: "header.prenom", component: "header" },
      { key: "seance", component: "body" },
      { key: "body_2", component: "body" },
      { key: "button.0", component: "button", buttonIndex: 0 },
    ],
  };
  assert.equal(variableToken(named, named.variables[0]), "prenom");
  assert.equal(variableToken(named, named.variables[1]), "seance");
  assert.equal(variableToken(named, named.variables[2]), "heure");
  assert.equal(variableToken(named, named.variables[3]), "1");
  const preview = renderTemplate(named, { "header.prenom": "Amel", seance: "Data", body_2: "18 h", "button.0": "abc" });
  assert.equal(preview.header, "Rappel pour Amel");
  assert.equal(preview.body, "Votre séance Data commence à 18 h.");
  assert.deepEqual(preview.buttons, [{ type: "url", text: "Voir", url: "https://9antra.tn/s/abc" }]);
});

test("template preview, cleaning and validation", () => {
  const values = initialTemplateValues(REPONSE, "Amel Ben Salah");
  assert.deepEqual(values, { "body.1": "Amel" });
  assert.deepEqual(initialTemplateValues(REPONSE, ""), {});

  const empty = renderTemplate(REPONSE, values);
  assert.match(empty.body, /^Bonjour Amel, .* : \{\{2\}\}/);
  let check = templateValidation(REPONSE, values);
  assert.equal(check.valid, false);
  assert.deepEqual(check.missing, ["body.2"]);

  const filled = { ...values, "body.2": "  la formation\ncommence   le 3 mars\t " };
  assert.equal(cleanTemplateValue(filled["body.2"]), "la formation commence le 3 mars");
  assert.match(renderTemplate(REPONSE, filled).body, /: la formation commence le 3 mars\n\nRépondez/);
  check = templateValidation(REPONSE, filled);
  assert.equal(check.valid, true);

  check = templateValidation(REPONSE, { ...values, "body.2": "x".repeat(1001) });
  assert.deepEqual(check.tooLong, ["body.2"]);
  check = templateValidation(REPONSE, { ...values, "body.2": "x".repeat(990) });
  assert.equal(check.bodyTooLong, true);
  assert.equal(templateValidation(null, {}).valid, false);
});

test("consecutive simple messages of the same author are grouped (tail and name shown once)", () => {
  const at = (minutes) => new Date(2026, 1, 10, 9, minutes).toISOString();
  const admin = { _id: "a1", name: "Sarra" };
  const other = { _id: "a2", name: "Karim" };
  const messages = [
    { id: "1", direction: "in", kind: "text", at: at(0) },
    { id: "2", direction: "in", kind: "media", at: at(1) },
    { id: "3", direction: "out", kind: "text", sentBy: admin, at: at(2) },
    { id: "4", direction: "out", kind: "text", sentBy: admin, at: at(3) },
    { id: "5", direction: "out", kind: "text", sentBy: other, at: at(4) },
    { id: "6", direction: "out", kind: "template", sentBy: other, at: at(5) },
    { id: "7", direction: "out", kind: "news", at: at(6) },
    { id: "8", direction: "in", kind: "button", at: at(7) },
    { id: "9", direction: "in", kind: "text", at: at(8) },
  ];
  const flags = Object.fromEntries(withGroupFlags(groupMessagesByDay(messages))
    .filter((item) => item.type === "message")
    .map((item) => [item.message.id, [item.first, item.last]]));
  assert.deepEqual(flags, {
    1: [true, false], 2: [false, true],
    3: [true, false], 4: [false, true],
    5: [true, true],
    6: [true, true], 7: [true, true], 8: [true, true],
    9: [true, true],
  });
});

test("a day separator starts a new group", () => {
  const messages = [
    { id: "a", direction: "in", kind: "text", at: new Date(2026, 1, 9, 23, 58).toISOString() },
    { id: "b", direction: "in", kind: "text", at: new Date(2026, 1, 10, 0, 1).toISOString() },
  ];
  const items = withGroupFlags(groupMessagesByDay(messages));
  assert.deepEqual(items.map((item) => item.type), ["day", "message", "day", "message"]);
  assert.deepEqual(items.filter((item) => item.type === "message").map((item) => [item.first, item.last]), [[true, true], [true, true]]);
  assert.deepEqual(withGroupFlags(), []);
});

test("window progress and avatar dot follow the 24 h window", () => {
  const hour = 3_600_000;
  assert.equal(windowProgress({ open: true, remainingMs: 12 * hour }), 50);
  assert.equal(windowProgress({ open: true, remainingMs: 30 * hour }), 100);
  assert.equal(windowProgress({ open: false, remainingMs: 0 }), 0);
  assert.equal(windowProgress(null), 0);
  assert.equal(windowDot({ open: true, closingSoon: false }), "open");
  assert.equal(windowDot({ open: true, closingSoon: true }), "soon");
  assert.equal(windowDot({ open: false, closingSoon: false }), null);
  assert.equal(windowDot(undefined), null);
});

test("insertText replaces the selection and returns the caret after the insert", () => {
  assert.deepEqual(insertText("Bonjour !", " Amel", 7), { text: "Bonjour Amel !", caret: 12 });
  assert.deepEqual(insertText("Bonjour Karim", "Amel", 8, 13), { text: "Bonjour Amel", caret: 12 });
  assert.deepEqual(insertText("Merci", " 🙏"), { text: "Merci 🙏", caret: 8 });
  assert.deepEqual(insertText("abc", "x", 10, 2), { text: "abcx", caret: 4 });
  assert.deepEqual(insertText(null, "👍", 0), { text: "👍", caret: 2 });
});
