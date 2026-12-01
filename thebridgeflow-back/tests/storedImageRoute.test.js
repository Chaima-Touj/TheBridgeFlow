import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import { createStoredImageHandler } from "../controllers/storedImage.controller.js";
import storedImageRoutes from "../routes/storedImage.routes.js";
import { decodeDataImage } from "../utils/linkPreview.js";
import { storedImageVersion } from "../utils/storedImage.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const ID = "6afce1a2160482bcc3cbb63e";
const VERSION = storedImageVersion(PNG);
const IMAGE = { ...decodeDataImage(PNG), version: VERSION };

// Application minimale : helmet() comme server.js (CORP same-origin par défaut).
async function withServer(router, run) {
  const app = express();
  app.use(helmet());
  app.use("/api/images", router);
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  try {
    await run(`http://127.0.0.1:${server.address().port}/api/images`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function fakeRouter(loadImage) {
  const router = express.Router();
  router.get("/:kind/:id", createStoredImageHandler(loadImage));
  return router;
}

test("serves the decoded image with a one-year cache for the current version", async () => {
  const calls = [];
  const router = fakeRouter(async (kind, id) => {
    calls.push([kind, id]);
    return IMAGE;
  });
  await withServer(router, async (base) => {
    const response = await fetch(`${base}/news/${ID}?v=${VERSION}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
    assert.equal(response.headers.get("etag"), `"${VERSION}"`);
    assert.equal(response.headers.get("cross-origin-resource-policy"), "cross-origin");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), IMAGE.buffer);
  });
  assert.deepEqual(calls, [["news", ID]]);
});

test("a missing or stale version gets a short cache", async () => {
  await withServer(fakeRouter(async () => IMAGE), async (base) => {
    for (const query of ["", "?v=000000000000", `?v=${VERSION}&v=${VERSION}`]) {
      const response = await fetch(`${base}/testimonial/${ID}${query}`);
      assert.equal(response.status, 200, query);
      assert.equal(response.headers.get("cache-control"), "public, max-age=300", query);
      assert.equal(response.headers.get("etag"), `"${VERSION}"`);
      await response.arrayBuffer();
    }
  });
});

test("If-None-Match with the current version answers 304 without a body", async () => {
  await withServer(fakeRouter(async () => IMAGE), async (base) => {
    for (const tag of [`"${VERSION}"`, `W/"${VERSION}"`, `"other", "${VERSION}"`]) {
      const response = await fetch(`${base}/screenshot/${ID}?v=${VERSION}`, { headers: { "If-None-Match": tag } });
      assert.equal(response.status, 304, tag);
      assert.equal(response.headers.get("etag"), `"${VERSION}"`);
      assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
      assert.equal((await response.arrayBuffer()).byteLength, 0);
    }
    const changed = await fetch(`${base}/screenshot/${ID}`, { headers: { "If-None-Match": '"000000000000"' } });
    assert.equal(changed.status, 200);
    await changed.arrayBuffer();
  });
});

test("unknown image: 404 JSON", async () => {
  await withServer(fakeRouter(async () => null), async (base) => {
    const response = await fetch(`${base}/news/${ID}`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { message: "Image introuvable." });
    assert.equal(response.headers.get("cache-control"), null);
  });
});

test("real route: unknown kinds and invalid ids are refused without any database access", async () => {
  await withServer(storedImageRoutes, async (base) => {
    for (const url of [`${base}/formation/${ID}`, `${base}/news/not-an-id`, `${base}/news/${ID}0`, `${base}/__proto__/${ID}`]) {
      const response = await fetch(url);
      assert.equal(response.status, 404, url);
      assert.deepEqual(await response.json(), { message: "Image introuvable." });
    }
  });
});

test("server.js mounts /api/images with its own limiter, never apiLimiter", () => {
  const serverFile = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "server.js");
  const source = fs.readFileSync(serverFile, "utf8");
  const mounts = source.split(/\r?\n/).filter((line) => /app\.use\(\s*["']\/api\/images["']/.test(line));
  assert.equal(mounts.length, 1);
  assert.match(mounts[0], /app\.use\(\s*"\/api\/images",\s*imageLimiter,\s*storedImageRoutes\s*\)/);
  // apiLimiter n'est appliqué que route par route, jamais à tout /api.
  assert.doesNotMatch(source, /app\.use\(\s*apiLimiter/);
  assert.doesNotMatch(source, /app\.use\(\s*["']\/api["']/);
  const limiter = /const imageLimiter = rateLimit\(\{([\s\S]*?)\}\);/.exec(source);
  assert.ok(limiter, "imageLimiter is declared");
  const max = Number(/max:\s*(\d+)/.exec(limiter[1])?.[1]);
  assert.ok(max >= 1000, `generous limit (${max})`);
});
