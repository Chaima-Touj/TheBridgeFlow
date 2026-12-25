import test from "node:test";
import assert from "node:assert/strict";
import { navRoom, pickNavMode, NAV_MODES, NAV_MEASURED_LEVELS, NAV_MIN_VIEWPORT } from "./adaptiveNavMode.js";
import { BREAKPOINTS } from "../constants/breakpoints.js";

// Largeurs de rangée de l'ordre de celles mesurées en français
// (la langue la plus longue) : large, medium, small, tight, minimal.
const FR = [1500, 1350, 1220, 1160, 1070];

test("large screens get the reference layout", () => {
  assert.equal(pickNavMode(1808, FR, 1920), NAV_MODES.LARGE);
  assert.equal(pickNavMode(1512, FR, 1536), NAV_MODES.LARGE);
});

test("below 1536px the large layout is never used, even when it would fit", () => {
  const short = [900, 850, 800, 760, 700];
  assert.equal(pickNavMode(1511, short, 1535), NAV_MODES.MEDIUM);
});

test("below 1280px the medium layout is never used, even when it would fit", () => {
  const short = [900, 850, 800, 760, 700];
  assert.equal(pickNavMode(1256, short, 1280), NAV_MODES.MEDIUM);
  assert.equal(pickNavMode(1255, short, 1279), NAV_MODES.SMALL);
});

test("a tier that does not fit gives way to the next one instead of wrapping", () => {
  assert.equal(pickNavMode(1256, FR, 1280), NAV_MODES.SMALL);
  assert.equal(pickNavMode(1200, FR, 1224), NAV_MODES.TIGHT);
  assert.equal(pickNavMode(1100, FR, 1124), NAV_MODES.MINIMAL);
});

test("collapses to the hamburger when no row fits", () => {
  assert.equal(pickNavMode(1000, FR, 1024), NAV_MODES.COLLAPSED);
});

test("a row that fits exactly is kept", () => {
  assert.equal(pickNavMode(FR[1], FR, 1440), NAV_MODES.MEDIUM);
  assert.equal(pickNavMode(FR[1] - 1, FR, 1440), NAV_MODES.SMALL);
});

test("hiding the scrollbar does not give the row more room", () => {
  const visible = navRoom(1082, 1088, 0);
  assert.deepEqual(visible, { room: 1082, widest: 6 });
  // Page figée par le menu ouvert : la barre gagne 6px, pas la rangée.
  assert.deepEqual(navRoom(1088, 1088, visible.widest), { room: 1082, widest: 6 });
});

test("the whole bar is available when scrollbars take no room", () => {
  assert.deepEqual(navRoom(1024, 1024, 0), { room: 1024, widest: 0 });
  // Zoom tactile : la fenêtre annoncée est plus étroite que la page.
  assert.deepEqual(navRoom(1024, 600, 0), { room: 1024, widest: 0 });
});

test("measured levels are ordered from widest to narrowest", () => {
  assert.deepEqual(NAV_MEASURED_LEVELS, [
    NAV_MODES.LARGE, NAV_MODES.MEDIUM, NAV_MODES.SMALL, NAV_MODES.TIGHT, NAV_MODES.MINIMAL,
  ]);
});

test("the tiers start at the shared breakpoints", () => {
  assert.equal(NAV_MIN_VIEWPORT[NAV_MODES.LARGE], BREAKPOINTS.wideXl);
  assert.equal(NAV_MIN_VIEWPORT[NAV_MODES.MEDIUM], BREAKPOINTS.wide);
  assert.equal(BREAKPOINTS.wide, 1280);
  assert.equal(BREAKPOINTS.wideXl, 1536);
});
