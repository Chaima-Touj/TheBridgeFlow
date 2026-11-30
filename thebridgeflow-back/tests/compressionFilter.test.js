import test from "node:test";
import assert from "node:assert/strict";
import compression from "compression";
import { shouldSkipCompression } from "../utils/compressionFilter.js";

const request = (originalUrl, headers = {}) => ({ originalUrl, url: originalUrl, headers });
const response = (contentType) => ({ getHeader: (name) => (name === "Content-Type" ? contentType : undefined) });
const compressed = (req, res) => !shouldSkipCompression(req, res) && compression.filter(req, res);

test("JSON and the sitemap are compressed", () => {
  assert.equal(compressed(request("/api/offers?page=2"), response("application/json; charset=utf-8")), true);
  assert.equal(compressed(request("/sitemap.xml"), response("application/xml; charset=utf-8")), true);
});

test("videos and Range requests are never compressed", () => {
  assert.equal(shouldSkipCompression(request("/anything"), response("video/mp4")), true);
  assert.equal(shouldSkipCompression(request("/api/drive-video/abc123"), response("application/octet-stream")), true);
  assert.equal(shouldSkipCompression(request("/api/drive-video"), response("application/json")), true);
  assert.equal(shouldSkipCompression(request("/uploads/testimonials/clip.webm?v=1"), response(undefined)), true);
  assert.equal(shouldSkipCompression(request("/uploads/doc.json", { range: "bytes=0-99" }), response("application/json")), true);
});

test("other paths are not excluded by prefix lookalikes", () => {
  assert.equal(shouldSkipCompression(request("/api/drive-videos"), response("application/json")), false);
  assert.equal(shouldSkipCompression(request("/uploads/testimonials-old/a.json"), response("application/json")), false);
  assert.equal(shouldSkipCompression(request("/api/drive-thumbnail/x"), response("image/jpeg")), false);
});
