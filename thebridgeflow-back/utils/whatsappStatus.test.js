import assert from "node:assert/strict";
import test from "node:test";
import {
  cumulativeWhatsAppCounts,
  shouldApplyWhatsAppStatus,
  WHATSAPP_STATUS_FILTERS,
} from "./whatsappStatus.js";

const at = (minutes) => new Date(Date.UTC(2026, 11, 24, 10, minutes));

test("counts cumulatively: a read message is also sent and delivered", () => {
  // Cas réel : 2 messages lus, aucun « sent » ni « delivered » restant.
  assert.deepEqual(cumulativeWhatsAppCounts({ read: 2 }), {
    recipients: 2, sent: 2, delivered: 2, read: 2, failed: 0, pending: 0, skipped: 0,
  });
  assert.deepEqual(cumulativeWhatsAppCounts({ pending: 3, sending: 1, sent: 4, delivered: 5, read: 6, failed: 2, skipped: 1 }), {
    recipients: 22, sent: 15, delivered: 11, read: 6, failed: 2, pending: 4, skipped: 1,
  });
  assert.deepEqual(cumulativeWhatsAppCounts(), {
    recipients: 0, sent: 0, delivered: 0, read: 0, failed: 0, pending: 0, skipped: 0,
  });
});

test("detail filters match the cumulative counters", () => {
  const raw = { pending: 1, sending: 1, sent: 2, delivered: 3, read: 4, failed: 5, skipped: 6 };
  const totals = cumulativeWhatsAppCounts(raw);
  for (const [filter, statuses] of Object.entries(WHATSAPP_STATUS_FILTERS)) {
    const fromFilter = statuses.reduce((total, status) => total + raw[status], 0);
    assert.equal(fromFilter, totals[filter], filter);
  }
});

test("never moves a status backwards when webhooks arrive out of order", () => {
  // read avant delivered : le delivered tardif est ignoré.
  assert.equal(shouldApplyWhatsAppStatus({ status: "read", statusUpdatedAt: at(2) }, { status: "delivered", statusUpdatedAt: at(1) }), false);
  assert.equal(shouldApplyWhatsAppStatus({ status: "read", statusUpdatedAt: at(1) }, { status: "delivered", statusUpdatedAt: at(5) }), false);
  assert.equal(shouldApplyWhatsAppStatus({ status: "delivered", statusUpdatedAt: at(1) }, { status: "sent", statusUpdatedAt: at(3) }), false);
  // Progression normale.
  assert.equal(shouldApplyWhatsAppStatus({ status: "sent", statusUpdatedAt: at(1) }, { status: "delivered", statusUpdatedAt: at(2) }), true);
  assert.equal(shouldApplyWhatsAppStatus({ status: "delivered", statusUpdatedAt: at(2) }, { status: "read", statusUpdatedAt: at(3) }), true);
  // Un read peut sauter delivered.
  assert.equal(shouldApplyWhatsAppStatus({ status: "sent", statusUpdatedAt: at(1) }, { status: "read", statusUpdatedAt: at(2) }), true);
});

test("a failure only replaces a message that was merely sent", () => {
  assert.equal(shouldApplyWhatsAppStatus({ status: "sent", statusUpdatedAt: at(1) }, { status: "failed", statusUpdatedAt: at(2) }), true);
  assert.equal(shouldApplyWhatsAppStatus({ status: "delivered", statusUpdatedAt: at(1) }, { status: "failed", statusUpdatedAt: at(2) }), false);
  assert.equal(shouldApplyWhatsAppStatus({ status: "read", statusUpdatedAt: at(1) }, { status: "failed", statusUpdatedAt: at(2) }), false);
  // Un delivered arrivé après un failed prouve la réception.
  assert.equal(shouldApplyWhatsAppStatus({ status: "failed", statusUpdatedAt: at(1) }, { status: "delivered", statusUpdatedAt: at(2) }), true);
});

test("ignores duplicate or older webhooks for the same status, and unknown statuses", () => {
  assert.equal(shouldApplyWhatsAppStatus({ status: "delivered", statusUpdatedAt: at(2) }, { status: "delivered", statusUpdatedAt: at(2) }), false);
  assert.equal(shouldApplyWhatsAppStatus({ status: "delivered", statusUpdatedAt: at(2) }, { status: "delivered", statusUpdatedAt: at(1) }), false);
  assert.equal(shouldApplyWhatsAppStatus({ status: "delivered", statusUpdatedAt: null }, { status: "delivered", statusUpdatedAt: at(1) }), true);
  assert.equal(shouldApplyWhatsAppStatus({ status: "skipped" }, { status: "read", statusUpdatedAt: at(1) }), false);
  assert.equal(shouldApplyWhatsAppStatus({ status: "sent" }, { status: "deleted", statusUpdatedAt: at(1) }), false);
});
