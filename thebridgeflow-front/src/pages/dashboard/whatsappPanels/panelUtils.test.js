import assert from "node:assert/strict";
import test from "node:test";
import {
  appendRecipients,
  campaignFilterCounts,
  campaignPath,
  campaignSegments,
  conversationPath,
  filterCampaigns,
  filterOptOuts,
  mergeRecipients,
  normalizeObjectId,
  optOutFilterCounts,
  optOutFromConsent,
  optOutLead,
  optOutSummary,
  orderOptOuts,
  pendingDeadline,
  percentOf,
  refreshPlan,
  remainingTime,
  replaceById,
  retryOutcome,
  retryStillCurrent,
  sectionParams,
  sendingState,
  shortDateLabel,
  stepRate,
} from "./panelUtils.js";

const campaign = (id, title, totals) => ({ _id: id, title, totals });
const C1 = campaign("1", "Rentrée 2027", { recipients: 252, sent: 200, delivered: 159, read: 41, failed: 11, pending: 40, skipped: 1 });
const C2 = campaign("2", "Atelier CV", { recipients: 7, sent: 7, delivered: 7, read: 4, failed: 0, pending: 0, skipped: 0 });
const C3 = campaign("3", "Hackathon", { recipients: 222, sent: 212, delivered: 203, read: 129, failed: 6, pending: 0, skipped: 4 });

test("only a MongoDB id is accepted from the URL", () => {
  assert.equal(normalizeObjectId("6b2e3718b7aa1eb2ad8b2c43"), "6b2e3718b7aa1eb2ad8b2c43");
  assert.equal(normalizeObjectId("../x"), "");
  assert.equal(normalizeObjectId(null), "");
});

test("the row bar splits cumulative totals into parts that add up to the recipients", () => {
  const segments = campaignSegments(C1);
  assert.deepEqual(segments, [
    { key: "read", value: 41 }, { key: "delivered", value: 118 }, { key: "sent", value: 41 }, { key: "rest", value: 52 },
  ]);
  assert.equal(segments.reduce((sum, part) => sum + part.value, 0), 252);
  assert.deepEqual(campaignSegments(C2), [{ key: "read", value: 4 }, { key: "delivered", value: 3 }]);
  assert.deepEqual(campaignSegments({}), []);
});

test("a percentage never rounds up to 100 or down to 0", () => {
  assert.equal(percentOf(999, 1000), 99);
  assert.equal(percentOf(1, 1000), 1);
  assert.equal(percentOf(1000, 1000), 100);
  assert.equal(percentOf(0, 10), 0);
  assert.equal(percentOf(3, 0), null);
});

test("small groups show a fraction instead of a percentage", () => {
  assert.deepEqual(stepRate(4, 7), { kind: "fraction", value: 4, base: 7 });
  assert.deepEqual(stepRate(200, 252), { kind: "percent", percent: 79 });
  assert.equal(stepRate(0, 0), null);
});

test("campaigns are filtered by state and by title, accents ignored", () => {
  const all = [C1, C2, C3];
  assert.deepEqual(campaignFilterCounts(all), { all: 3, active: 1, failed: 2 });
  assert.deepEqual(filterCampaigns(all, { filter: "active" }).map((c) => c._id), ["1"]);
  assert.deepEqual(filterCampaigns(all, { filter: "failed" }).map((c) => c._id), ["1", "3"]);
  assert.deepEqual(filterCampaigns(all, { query: " rentree " }).map((c) => c._id), ["1"]);
});

const NOW = Date.parse("2026-12-25T10:40:00Z");
const pending = { _id: "p", name: "Mehdi Gharbi", phone: "+216 50 000 066", status: "pending", pendingSince: "2026-12-25T07:57:00Z", changedAt: "2026-12-25T07:57:00Z", lastEvent: { action: "opt_out_requested", source: "whatsapp_text" } };
const left = { _id: "l", name: "Sarra Khélifi", phone: "21620000055", status: "unsubscribed", changedAt: "2026-12-25T08:27:00Z", lastEvent: { action: "opt_out", source: "whatsapp_yes" } };
const back = { _id: "b", name: "Nour", phone: "", status: "subscribed", changedAt: "2026-12-24T09:27:00Z", lastEvent: { action: "resubscribed", source: "admin", adminName: "Admin" } };

test("students waiting for confirmation come first, the closest deadline on top", () => {
  const sooner = { ...pending, _id: "p2", pendingSince: "2026-12-24T12:00:00Z", changedAt: "2026-12-24T12:00:00Z" };
  assert.deepEqual(orderOptOuts([back, left, pending, sooner]).map((s) => s._id), ["p2", "p", "l", "b"]);
});

test("opt-outs are filtered by status, name or phone digits", () => {
  const all = [pending, left, back];
  assert.deepEqual(optOutFilterCounts(all), { all: 3, pending: 1, unsubscribed: 1, subscribed: 1 });
  assert.deepEqual(filterOptOuts(all, { filter: "unsubscribed" }).map((s) => s._id), ["l"]);
  assert.deepEqual(filterOptOuts(all, { query: "khelifi" }).map((s) => s._id), ["l"]);
  assert.deepEqual(filterOptOuts(all, { query: "50 000" }).map((s) => s._id), ["p"]);
  assert.deepEqual(filterOptOuts(all, { query: "+216 20" }).map((s) => s._id), ["l"]);
  // Chiffre isolé ou nom contenant des chiffres : pas de recherche par numéro.
  assert.deepEqual(filterOptOuts(all, { query: "5" }), []);
  assert.deepEqual(filterOptOuts(all, { query: "Étudiant 000" }), []);
});

test("the deadline comes from the server, or 24 h after the request", () => {
  assert.equal(pendingDeadline(pending), Date.parse("2026-12-26T07:57:00Z"));
  assert.equal(pendingDeadline({ ...pending, pendingExpiresAt: "2026-12-26T00:00:00Z" }), Date.parse("2026-12-26T00:00:00Z"));
  assert.equal(pendingDeadline(left), null);
  const remaining = remainingTime(pendingDeadline(pending), NOW);
  assert.equal(remaining.hours, 21);
  assert.equal(remaining.minutes, 17);
  assert.ok(remaining.ratio > 0.88 && remaining.ratio < 0.89);
  assert.deepEqual(remainingTime(NOW - 1, NOW), { hours: 0, minutes: 0, ratio: 0 });
});

test("the summary says how the student left, or how they came back", () => {
  assert.deepEqual(optOutSummary(pending), { kind: "pending" });
  assert.deepEqual(optOutSummary(left), { kind: "source", source: "whatsapp_yes" });
  assert.deepEqual(optOutSummary(back), { kind: "admin", name: "Admin" });
  assert.deepEqual(optOutSummary({ ...left, lastEvent: null }), { kind: "unknown" });
  assert.deepEqual(optOutSummary({ ...left, lastEvent: { action: "opt_out", source: "new_source" } }), { kind: "unknown" });
  assert.deepEqual(optOutSummary({ ...back, lastEvent: { action: "opt_out_cancelled", source: "whatsapp_no" } }), { kind: "action", action: "opt_out_cancelled" });
  // Réabonné seul depuis son compte après une désinscription : l'ancienne origine serait fausse.
  assert.deepEqual(optOutSummary({ ...left, status: "subscribed" }), { kind: "status", status: "subscribed" });
});

test("after a retry, the failures left are explained", () => {
  const outcome = retryOutcome(11, { requeued: 8, uncertain: 1 });
  assert.deepEqual(outcome, { requeued: 8, uncertain: 1, refused: 2, remaining: 3 });
  assert.equal(retryStillCurrent(outcome, 3), true);
  assert.equal(retryStillCurrent(outcome, 5), false); // nouveaux échecs : le bouton revient
  assert.equal(retryStillCurrent(undefined, 5), false);
  assert.deepEqual(retryOutcome(2, { requeued: 3, uncertain: 0 }), { requeued: 3, uncertain: 0, refused: 0, remaining: 0 });
});

test("the retry report uses the server's count, not the one displayed before the click", () => {
  // 5 échecs affichés, mais 3 de plus (délais dépassés) arrivés depuis.
  const outcome = retryOutcome(5, { requeued: 3, uncertain: 3, failed: 5 });
  assert.deepEqual(outcome, { requeued: 3, uncertain: 3, refused: 2, remaining: 5 });
  assert.equal(retryStillCurrent(outcome, 5), true);
  assert.deepEqual(retryOutcome(4, { requeued: 4, uncertain: 0, failed: 0 }), { requeued: 4, uncertain: 0, refused: 0, remaining: 0 });
  // Serveur plus ancien, sans ce compte : jamais moins que les échecs incertains.
  assert.equal(retryOutcome(5, { requeued: 5, uncertain: 3 }).remaining, 3);
});

test("recipients are updated in place and appended without duplicates", () => {
  const rows = [{ _id: "a", status: "sent" }, { _id: "b", status: "sent" }, { _id: "c", status: "sent" }];
  assert.deepEqual(mergeRecipients(rows, [{ _id: "b", status: "read" }]).map((r) => r.status), ["sent", "read", "sent"]);
  assert.deepEqual(appendRecipients(rows, [{ _id: "c", status: "read" }, { _id: "d", status: "sent" }]).map((r) => r._id), ["a", "b", "c", "d"]);
});

test("the sending state follows what blocks the queue first", () => {
  const base = { enabled: true, paused: null, throttledUntil: null, remaining: 10 };
  assert.equal(sendingState(base), "on");
  assert.equal(sendingState({ ...base, remaining: 0 }), "full");
  assert.equal(sendingState({ ...base, throttledUntil: "2026-12-25T11:00:00Z" }), "slow");
  assert.equal(sendingState({ ...base, paused: {}, throttledUntil: "x" }), "paused");
  assert.equal(sendingState({ ...base, enabled: false, paused: {} }), "off");
});

test("list dates: time today, yesterday, then day and month", () => {
  const now = new Date(2026, 11, 25, 12, 0).getTime();
  assert.deepEqual(shortDateLabel(new Date(2026, 11, 25, 7, 27), now, "fr"), { kind: "time", text: "07:27" });
  assert.equal(shortDateLabel(new Date(2026, 11, 24, 7, 27), now, "fr").kind, "yesterday");
  assert.equal(shortDateLabel(new Date(2026, 11, 3, 9, 0), now, "fr").text, "3 déc.");
  assert.match(shortDateLabel(new Date(2025, 11, 3, 9, 0), now, "fr").text, /2025/);
  assert.equal(shortDateLabel(null, now, "fr").text, "");
});

test("each section keeps only its own selection in the URL", () => {
  const params = new URLSearchParams("tab=campaigns&campaign=1&status=failed&phone=216&student=2&x=1");
  assert.equal(sectionParams(params, "optouts").toString(), "tab=optouts&student=2&x=1");
  assert.equal(sectionParams(params, "conversations").toString(), "tab=conversations&phone=216&x=1");
  assert.equal(params.get("campaign"), "1"); // l'original n'est pas modifié
});

test("an old campaign address opens the same campaign with the same filter", () => {
  const id = "6b2e3718b7aa1eb2ad8b2c43";
  assert.equal(campaignPath(id, "failed"), `/dashboard/admin/whatsapp?tab=campaigns&campaign=${id}&status=failed`);
  assert.equal(campaignPath(id, "all"), `/dashboard/admin/whatsapp?tab=campaigns&campaign=${id}`);
  assert.equal(campaignPath(id, "bogus"), `/dashboard/admin/whatsapp?tab=campaigns&campaign=${id}`);
  assert.equal(campaignPath("../../x"), "/dashboard/admin/whatsapp?tab=campaigns");
});

test("a refresh asks again for every row already shown, in pages the server accepts", () => {
  assert.deepEqual(refreshPlan(0), { rows: 50, limit: 50, pages: 1 });
  assert.deepEqual(refreshPlan(50), { rows: 50, limit: 50, pages: 1 });
  assert.deepEqual(refreshPlan(51), { rows: 100, limit: 100, pages: 1 });
  assert.deepEqual(refreshPlan(150), { rows: 150, limit: 100, pages: 2 });
  assert.deepEqual(refreshPlan(252), { rows: 300, limit: 100, pages: 3 });
});

test("a consent sheet becomes the same row as the dashboard", () => {
  const sheet = {
    student: { _id: "p", name: "Mehdi", phone: "21650000066", status: "pending", whatsappOptOutAt: null, pendingSince: "2026-12-25T07:57:00.000Z", pendingExpiresAt: "2026-12-26T07:57:00.000Z" },
    history: [{ _id: "e", action: "opt_out_requested", source: "whatsapp_text", adminName: "", createdAt: "2026-12-25T07:57:00.500Z" }],
  };
  assert.deepEqual(optOutFromConsent(sheet), {
    _id: "p", name: "Mehdi", phone: "21650000066", status: "pending", whatsappOptOutAt: null,
    pendingSince: "2026-12-25T07:57:00.000Z", pendingExpiresAt: "2026-12-26T07:57:00.000Z",
    changedAt: "2026-12-25T07:57:00.500Z",
    lastEvent: { action: "opt_out_requested", source: "whatsapp_text", adminName: "", createdAt: "2026-12-25T07:57:00.500Z" },
  });
  const older = optOutFromConsent({ student: { ...sheet.student, status: "unsubscribed", pendingSince: null, whatsappOptOutAt: "2026-12-20T09:27:00.000Z" }, history: [] });
  assert.equal(older.changedAt, "2026-12-20T09:27:00.000Z");
  assert.equal(older.lastEvent, null);
  assert.equal(optOutFromConsent(null), null);
});

test("the detail title follows the status, and the date is dropped when it is unknown", () => {
  assert.deepEqual(optOutLead(pending), { key: "pending", date: null });
  assert.deepEqual(optOutLead(left), { key: "unsubscribed", date: left.changedAt });
  assert.deepEqual(optOutLead(back), { key: "resubscribed", date: back.changedAt });
  assert.deepEqual(optOutLead({ ...back, lastEvent: { action: "opt_out_cancelled" } }), { key: "kept", date: back.changedAt });
  assert.deepEqual(optOutLead({ ...back, lastEvent: { action: "opt_in" } }), { key: "subscribed", date: back.changedAt });
  // Réabonné seul : la date connue est celle de la désinscription, pas du retour.
  assert.deepEqual(optOutLead({ ...left, status: "subscribed" }), { key: "status", date: null });
  assert.deepEqual(optOutLead({ ...left, changedAt: null }), { key: "status", date: null });
});

test("changing one student or one campaign keeps the other rows as they are", () => {
  const rows = [{ _id: "a", n: 1 }, { _id: "b", n: 1 }];
  const next = replaceById(rows, { _id: "b", n: 2 });
  assert.equal(next[0], rows[0]);
  assert.equal(next[1].n, 2);
  assert.equal(replaceById(rows, { _id: "z", n: 9 }), rows);
});

test("a conversation opens in its own section", () => {
  assert.equal(conversationPath("21622345678"), "/dashboard/admin/whatsapp?tab=conversations&phone=21622345678");
});
