import test from "node:test";
import assert from "node:assert/strict";
import {
  INDEXNOW_BACKOFF_MAX_MS, INDEXNOW_BACKOFF_MIN_MS, INDEXNOW_DEFAULT_KEY, INDEXNOW_ENDPOINT, INDEXNOW_FIRST_WINDOW_MS, INDEXNOW_MAX_URLS,
  collectIndexNowUrls, indexNowConfig, indexNowOutcome, indexNowPayload, isValidIndexNowKey, nextBackoffMs,
} from "../utils/indexNow.js";
import { createIndexNowJob } from "../services/indexNow.service.js";

const SITE = "https://9antra.tn";
const PROD = { NODE_ENV: "production", CLIENT_URL: SITE };

test("enabled only in production for https://9antra.tn, unless disabled", () => {
  assert.deepEqual(indexNowConfig(PROD), {
    enabled: true, key: INDEXNOW_DEFAULT_KEY, siteUrl: SITE, host: "9antra.tn",
    keyLocation: `${SITE}/${INDEXNOW_DEFAULT_KEY}.txt`,
  });
  assert.equal(INDEXNOW_DEFAULT_KEY, "f6cd95100ef60ee0188fe803f245138e");
  assert.equal(indexNowConfig({ NODE_ENV: "production" }).enabled, true);
  assert.equal(indexNowConfig({ ...PROD, CLIENT_URL: "https://9antra.tn/" }).enabled, true);
  assert.equal(indexNowConfig({ ...PROD, NODE_ENV: "development" }).enabled, false);
  assert.equal(indexNowConfig({ CLIENT_URL: SITE }).enabled, false);
  assert.equal(indexNowConfig({ ...PROD, CLIENT_URL: "http://localhost:5173" }).enabled, false);
  assert.equal(indexNowConfig({ ...PROD, CLIENT_URL: "https://staging.9antra.tn" }).enabled, false);
  assert.equal(indexNowConfig({ ...PROD, INDEXNOW_DISABLED: "true" }).enabled, false);
  const custom = indexNowConfig({ ...PROD, INDEXNOW_KEY: "abcdef0123456789" });
  assert.equal(custom.key, "abcdef0123456789");
  assert.equal(custom.keyLocation, `${SITE}/abcdef0123456789.txt`);
  assert.equal(indexNowConfig({ ...PROD, INDEXNOW_KEY: "bad key!" }).enabled, false);
  assert.equal(isValidIndexNowKey("short"), false);
  assert.equal(isValidIndexNowKey("a".repeat(129)), false);
});

test("changed content: entity pages, their list pages and the home page", () => {
  assert.deepEqual(collectIndexNowUrls({ siteUrl: SITE }), []);
  assert.deepEqual(collectIndexNowUrls({ siteUrl: SITE, formations: [{ slug: "" }], offers: [{}] }), []);
  assert.deepEqual(collectIndexNowUrls({
    siteUrl: `${SITE}/`,
    formations: [{ slug: "devops" }, { slug: "devops" }],
    offers: [{ _id: "6a33efd3e84724e51eb60848" }],
    events: [{ _id: "6abea2adf618c2e5bab05404" }],
    news: [{ _id: "6af3784f9e5850f021cb0760" }],
    studentWorks: [{ _id: "6a9b0401a6004008b020cf5c", kind: "presentation" }, { _id: "6a9b0401a6004008b020cf5d", kind: "report" }, { _id: "6a9b0401a6004008b020cf5e", kind: "other" }],
  }), [
    `${SITE}/formations/devops`,
    `${SITE}/offers/6a33efd3e84724e51eb60848`,
    `${SITE}/events/6abea2adf618c2e5bab05404`,
    `${SITE}/blog/6af3784f9e5850f021cb0760`,
    `${SITE}/presentations-pfe/6a9b0401a6004008b020cf5c`,
    `${SITE}/rapports-stage-pfe/6a9b0401a6004008b020cf5d`,
    `${SITE}/formations`, `${SITE}/pack-pfe`, `${SITE}/summer-camp`,
    `${SITE}/offers`, `${SITE}/events`, `${SITE}/blog`, `${SITE}/presentations-pfe`, `${SITE}/rapports-stage-pfe`,
    `${SITE}/`,
  ]);
  assert.deepEqual(collectIndexNowUrls({ siteUrl: SITE, news: [{ _id: "6af3784f9e5850f021cb0760" }] }), [`${SITE}/blog/6af3784f9e5850f021cb0760`, `${SITE}/blog`, `${SITE}/`]);
  const many = Array.from({ length: INDEXNOW_MAX_URLS + 5 }, (_, i) => ({ _id: `id${i}` }));
  assert.equal(collectIndexNowUrls({ siteUrl: SITE, offers: many }).length, INDEXNOW_MAX_URLS);
});

test("payload, outcomes and back-off", () => {
  const config = indexNowConfig(PROD);
  assert.deepEqual(indexNowPayload(config, [`${SITE}/`]), { host: "9antra.tn", key: INDEXNOW_DEFAULT_KEY, keyLocation: config.keyLocation, urlList: [`${SITE}/`] });
  assert.deepEqual(indexNowOutcome(200), { ok: true, advance: true, backoff: false });
  assert.deepEqual(indexNowOutcome(202), { ok: true, advance: true, backoff: false });
  assert.deepEqual(indexNowOutcome(429), { ok: false, advance: false, backoff: true });
  assert.equal(indexNowOutcome(422).advance, true);
  assert.equal(indexNowOutcome(403).advance, true);
  assert.equal(indexNowOutcome(500).advance, false);
  assert.equal(indexNowOutcome(0).advance, false);
  assert.equal(nextBackoffMs(0), INDEXNOW_BACKOFF_MIN_MS);
  assert.equal(nextBackoffMs(INDEXNOW_BACKOFF_MIN_MS), 2 * INDEXNOW_BACKOFF_MIN_MS);
  assert.equal(nextBackoffMs(INDEXNOW_BACKOFF_MAX_MS), INDEXNOW_BACKOFF_MAX_MS);
  assert.equal(nextBackoffMs(0, "7200"), 2 * 60 * 60 * 1000);
  assert.equal(nextBackoffMs(0, "nope"), INDEXNOW_BACKOFF_MIN_MS);
});

// Travail périodique avec horloge, base et réseau simulés.
function fakeJob({ status = 200, changed = { news: [{ _id: "6af3784f9e5850f021cb0760" }] }, env = PROD, fetchError = null, loadError = null } = {}) {
  const state = { clock: 1_000_000_000_000, sinces: [], requests: [], logs: [], errors: [] };
  const job = createIndexNowJob({
    env,
    now: () => state.clock,
    loadChanged: async (since) => {
      state.sinces.push(since.getTime());
      if (loadError) throw loadError;
      return typeof changed === "function" ? changed() : changed;
    },
    fetchImpl: async (url, options) => {
      state.requests.push({ url, ...options, body: JSON.parse(options.body) });
      if (fetchError) throw fetchError;
      return { status, headers: { get: () => null } };
    },
    logger: { log: (line) => state.logs.push(line), error: (line) => state.errors.push(line) },
  });
  return { job, state };
}

test("job: submits changed URLs once, then only what changed since the previous run", async () => {
  const { job, state } = fakeJob();
  const start = state.clock;
  assert.deepEqual(await job.run(), { submitted: 3, status: 200 });
  assert.equal(state.sinces[0], start - INDEXNOW_FIRST_WINDOW_MS);
  assert.equal(state.requests.length, 1);
  assert.equal(state.requests[0].url, INDEXNOW_ENDPOINT);
  assert.equal(state.requests[0].method, "POST");
  assert.deepEqual(state.requests[0].body.urlList, [`${SITE}/blog/6af3784f9e5850f021cb0760`, `${SITE}/blog`, `${SITE}/`]);
  assert.equal(state.requests[0].body.key, INDEXNOW_DEFAULT_KEY);
  assert.deepEqual(state.logs, ["[indexnow] 3 adresse(s) soumise(s) : HTTP 200"]);
  state.clock += 15 * 60 * 1000;
  await job.run();
  assert.equal(state.sinces[1], start);
});

test("job: nothing changed means no request; disabled job does nothing", async () => {
  const { job, state } = fakeJob({ changed: {} });
  assert.deepEqual(await job.run(), { submitted: 0 });
  assert.equal(state.requests.length, 0);
  assert.equal(state.logs.length + state.errors.length, 0);

  const disabled = fakeJob({ env: { NODE_ENV: "development" } });
  assert.equal(await disabled.job.run(), null);
  assert.equal(disabled.state.sinces.length, 0);
});

test("job: 429 pauses submissions and keeps pending content for later", async () => {
  const { job, state } = fakeJob({ status: 429 });
  const start = state.clock;
  assert.deepEqual(await job.run(), { submitted: 0, status: 429 });
  assert.match(state.errors[0], /HTTP 429, pause de 30 min/);
  state.clock += 15 * 60 * 1000;
  assert.equal(await job.run(), null);
  assert.equal(state.requests.length, 1);
  state.clock += 16 * 60 * 1000;
  await job.run();
  assert.equal(state.requests.length, 2);
  // Toujours depuis le premier passage : rien n'a été perdu.
  assert.equal(state.sinces.at(-1), start - INDEXNOW_FIRST_WINDOW_MS);
});

test("job: network and database errors never throw", async () => {
  const network = fakeJob({ fetchError: new Error("ECONNRESET") });
  assert.deepEqual(await network.job.run(), { submitted: 0, status: 0 });
  assert.match(network.state.errors[0], /ECONNRESET/);
  await network.job.run();
  assert.equal(network.state.sinces[1], network.state.sinces[0]);

  const database = fakeJob({ loadError: new Error("db down") });
  assert.equal(await database.job.run(), null);
  assert.match(database.state.errors[0], /db down/);
  assert.equal(database.state.requests.length, 0);
});
