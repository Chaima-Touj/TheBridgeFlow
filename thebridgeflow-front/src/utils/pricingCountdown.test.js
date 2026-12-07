import test from "node:test";
import assert from "node:assert/strict";
import { getPricingCountdown, PRICING_COUNTDOWN_CYCLE_MS, PRICING_COUNTDOWN_START_MS } from "./pricingCountdown.js";

test("starts with three full days and counts down in days, hours, minutes and seconds", () => {
  assert.deepEqual(getPricingCountdown(PRICING_COUNTDOWN_START_MS), {
    days: 3,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
  assert.deepEqual(getPricingCountdown(PRICING_COUNTDOWN_START_MS + 2 * 86400000 + 4 * 3600000 + 5 * 60000 + 7000), {
    days: 0,
    hours: 19,
    minutes: 54,
    seconds: 53,
  });
});

test("resets to three days at every exact 72-hour boundary without changing the offer", () => {
  assert.deepEqual(getPricingCountdown(PRICING_COUNTDOWN_START_MS + PRICING_COUNTDOWN_CYCLE_MS - 1000), {
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 1,
  });
  assert.deepEqual(getPricingCountdown(PRICING_COUNTDOWN_START_MS + PRICING_COUNTDOWN_CYCLE_MS), {
    days: 3,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
  assert.deepEqual(getPricingCountdown(PRICING_COUNTDOWN_START_MS + 2 * PRICING_COUNTDOWN_CYCLE_MS), {
    days: 3,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
});
