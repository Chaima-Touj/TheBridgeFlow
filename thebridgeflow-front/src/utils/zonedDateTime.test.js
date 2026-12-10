import test from "node:test";
import assert from "node:assert/strict";
import { getZonedDateTimeInputs, zonedDateTimeToDate } from "./zonedDateTime.js";

test("converts Tunisia wall-clock time to the same instant regardless of device timezone", () => {
  assert.equal(zonedDateTimeToDate("2026-12-10", "10:30", "Africa/Tunis").toISOString(), "2026-12-10T09:30:00.000Z");
});

test("converts a selected instant into date and time inputs for its timezone", () => {
  assert.deepEqual(getZonedDateTimeInputs(new Date("2026-12-10T09:30:00.000Z"), "Africa/Tunis"), {
    date: "2026-12-10",
    time: "10:30",
  });
});

test("rejects malformed or impossible local date and time values", () => {
  for (const [date, time] of [["2026-02-30", "10:30"], ["2026-12-10", "24:00"], ["2026-12-10", "10:60"]]) {
    assert.throws(() => zonedDateTimeToDate(date, time, "Africa/Tunis"), RangeError);
  }
});
