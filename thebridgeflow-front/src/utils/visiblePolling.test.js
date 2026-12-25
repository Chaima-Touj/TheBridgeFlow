import assert from "node:assert/strict";
import test from "node:test";
import { startVisiblePolling } from "./visiblePolling.js";

function fakeDocument() {
  const listeners = new Set();
  return {
    hidden: false,
    addEventListener: (type, listener) => { if (type === "visibilitychange") listeners.add(listener); },
    removeEventListener: (type, listener) => { if (type === "visibilitychange") listeners.delete(listener); },
    setHidden(value) {
      this.hidden = value;
      for (const listener of listeners) listener();
    },
    get listenerCount() { return listeners.size; },
  };
}

test("polls every 10 s while visible, pauses while hidden, refreshes at once when visible again", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const doc = fakeDocument();
  let calls = 0;
  const stop = startVisiblePolling(() => { calls += 1; }, 10_000, { immediate: true, doc });
  assert.equal(calls, 1, "immediate first call");

  t.mock.timers.tick(10_000);
  assert.equal(calls, 2);

  doc.setHidden(true);
  t.mock.timers.tick(30_000);
  assert.equal(calls, 2, "no call while the tab is hidden");

  doc.setHidden(false);
  assert.equal(calls, 3, "immediate refresh when the tab is visible again");
  t.mock.timers.tick(9_999);
  assert.equal(calls, 3);
  t.mock.timers.tick(1);
  assert.equal(calls, 4);

  stop();
  t.mock.timers.tick(60_000);
  doc.setHidden(false);
  assert.equal(calls, 4, "nothing after stop");
  assert.equal(doc.listenerCount, 0);
});

test("without immediate, the first call waits for the delay", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const doc = fakeDocument();
  let calls = 0;
  const stop = startVisiblePolling(() => { calls += 1; }, 5_000, { doc });
  assert.equal(calls, 0);
  t.mock.timers.tick(5_000);
  assert.equal(calls, 1);
  stop();
});
