import test from "node:test";
import assert from "node:assert/strict";
import { pickNavMode, NAV_MODES, NAV_MEASURED_LEVELS } from "./adaptiveNavMode.js";

// Largeurs de rangée de l'ordre de celles mesurées en français
// (la langue la plus longue) : full, compact, tight, minimal.
const FR = [1523, 1180, 1045, 965];

test("keeps the full nav with icons when it fits", () => {
  assert.equal(pickNavMode(1600, FR), NAV_MODES.FULL);
});

test("falls back to the compact nav when the full one does not fit", () => {
  // Rangée plafonnée à 1500px sur un grand écran (1500 - 20px de padding).
  assert.equal(pickNavMode(1480, FR), NAV_MODES.COMPACT);
});

test("falls back to the tight nav when the compact one does not fit", () => {
  assert.equal(pickNavMode(1100, FR), NAV_MODES.TIGHT);
});

test("falls back to the minimal nav when only the minimal row fits", () => {
  assert.equal(pickNavMode(1000, FR), NAV_MODES.MINIMAL);
});

test("collapses to the hamburger when no row fits", () => {
  assert.equal(pickNavMode(900, FR), NAV_MODES.COLLAPSED);
});

test("a row that fits exactly is kept", () => {
  assert.equal(pickNavMode(FR[1], FR), NAV_MODES.COMPACT);
  assert.equal(pickNavMode(FR[1] - 1, FR), NAV_MODES.TIGHT);
});

test("never skips a richer level that fits", () => {
  assert.equal(pickNavMode(3000, [1000, 800, 600, 500]), NAV_MODES.FULL);
});

test("measured levels are ordered from widest to narrowest", () => {
  assert.deepEqual(NAV_MEASURED_LEVELS, [
    NAV_MODES.FULL, NAV_MODES.COMPACT, NAV_MODES.TIGHT, NAV_MODES.MINIMAL,
  ]);
});
