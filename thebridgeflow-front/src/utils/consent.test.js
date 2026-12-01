import test from "node:test";
import assert from "node:assert/strict";

// Environnement navigateur minimal : window (événements) et localStorage.
const store = new Map();
globalThis.window = new EventTarget();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  },
});

const { getConsent, setConsent, onConsentChange } = await import("./consent.js");

test("no choice, or an unknown stored value, means no consent", () => {
  store.clear();
  assert.equal(getConsent(), null);
  store.set("cookie_consent", "maybe");
  assert.equal(getConsent(), null);
});

test("a choice is stored under the banner's historical key", () => {
  store.clear();
  setConsent("accepted");
  assert.equal(store.get("cookie_consent"), "accepted");
  assert.equal(getConsent(), "accepted");
  setConsent("refused");
  assert.equal(getConsent(), "refused");
});

test("listeners hear every valid choice until they unsubscribe", () => {
  store.clear();
  const heard = [];
  const stop = onConsentChange((value) => heard.push(value));
  setConsent("accepted");
  setConsent("whatever");
  setConsent("refused");
  stop();
  setConsent("accepted");
  assert.deepEqual(heard, ["accepted", "refused"]);
});

test("a blocked localStorage never breaks the page", () => {
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } },
  });
  try {
    assert.equal(getConsent(), null);
    const heard = [];
    const stop = onConsentChange((value) => heard.push(value));
    assert.doesNotThrow(() => setConsent("accepted"));
    stop();
    assert.deepEqual(heard, ["accepted"]);
  } finally {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: original });
  }
});
