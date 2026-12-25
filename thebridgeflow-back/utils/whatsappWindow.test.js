import assert from "node:assert/strict";
import test from "node:test";
import {
  WHATSAPP_WINDOW_MARGIN_MS,
  WHATSAPP_WINDOW_MS,
  whatsappWindowState,
} from "./whatsappWindow.js";

const RECEIVED = new Date("2026-12-24T10:00:00.000Z");
const after = (ms) => new Date(RECEIVED.getTime() + ms);

test("the window is open for 24 h after the last received message", () => {
  const state = whatsappWindowState(RECEIVED, after(60_000));
  assert.equal(state.open, true);
  assert.equal(state.expiresAt.toISOString(), "2026-12-25T10:00:00.000Z");
  assert.equal(state.remainingMs, WHATSAPP_WINDOW_MS - 60_000);
});

test("the last minute is treated as closed (safety margin against 131047)", () => {
  const justBefore = whatsappWindowState(RECEIVED, after(WHATSAPP_WINDOW_MS - WHATSAPP_WINDOW_MARGIN_MS - 1));
  assert.equal(justBefore.open, true);
  const inMargin = whatsappWindowState(RECEIVED, after(WHATSAPP_WINDOW_MS - WHATSAPP_WINDOW_MARGIN_MS));
  assert.equal(inMargin.open, false);
  // Temps restant réel (sans la marge), pour l'affichage.
  assert.equal(inMargin.remainingMs, WHATSAPP_WINDOW_MARGIN_MS);
});

test("the window is closed after 24 h, and when nothing was ever received", () => {
  const closed = whatsappWindowState(RECEIVED, after(WHATSAPP_WINDOW_MS + 1));
  assert.equal(closed.open, false);
  assert.equal(closed.remainingMs, 0);
  assert.deepEqual(whatsappWindowState(null, RECEIVED), { expiresAt: null, open: false, remainingMs: 0 });
  assert.deepEqual(whatsappWindowState("not a date", RECEIVED), { expiresAt: null, open: false, remainingMs: 0 });
});

test("accepts ISO strings (documents read without casting)", () => {
  const state = whatsappWindowState(RECEIVED.toISOString(), after(3600_000).toISOString());
  assert.equal(state.open, true);
  assert.equal(state.remainingMs, 23 * 3600_000);
});
