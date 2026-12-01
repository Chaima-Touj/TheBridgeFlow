import test from "node:test";
import assert from "node:assert/strict";
import { apiOrigin, isStoredImagePath, isUploadedMedia, resolveMediaUrl, toTestimonialItem } from "./testimonialMedia.js";

test("API origin is derived from VITE_API_URL", () => {
  assert.equal(apiOrigin("https://9antra.tn/api"), "https://9antra.tn");
  assert.equal(apiOrigin("https://9antra.tn/api/"), "https://9antra.tn");
  assert.equal(apiOrigin("http://localhost:5000/api"), "http://localhost:5000");
  assert.equal(apiOrigin("/api"), "");
});

test("only uploaded videos are prefixed with the API origin", () => {
  const uploaded = "/uploads/testimonials/6f1f8a2e-3b4c-4d5e-8f60-718293a4b5c6.mp4";
  assert.equal(isUploadedMedia(uploaded), true);
  assert.equal(resolveMediaUrl(uploaded, "https://9antra.tn/api"), `https://9antra.tn${uploaded}`);
  assert.equal(resolveMediaUrl(uploaded, "/api"), uploaded);
  const drive = "https://drive.google.com/file/d/abc/preview";
  assert.equal(isUploadedMedia(drive), false);
  assert.equal(resolveMediaUrl(drive, "https://9antra.tn/api"), drive);
  assert.equal(resolveMediaUrl("", "https://9antra.tn/api"), "");
  assert.equal(resolveMediaUrl(undefined, "https://9antra.tn/api"), undefined);
});

test("stored images (/api/images/…) are prefixed with the API origin", () => {
  const stored = "/api/images/news/6afce1a2160482bcc3cbb63e?v=0123456789ab";
  assert.equal(isStoredImagePath(stored), true);
  assert.equal(resolveMediaUrl(stored, "https://9antra.tn/api"), `https://9antra.tn${stored}`);
  assert.equal(resolveMediaUrl(stored, "http://localhost:5000/api"), `http://localhost:5000${stored}`);
  assert.equal(resolveMediaUrl(stored, "/api"), stored);
  // Le reste ne change pas : base64 (vues admin), images statiques du site, liens Drive et https.
  for (const value of [
    "data:image/jpeg;base64,xx",
    "/images/feedback-thumbs/img1.jpg",
    "https://drive.google.com/thumbnail?id=abc&sz=w1000",
    "https://example.com/api/images/news/6afce1a2160482bcc3cbb63e",
    "api/images/news/6afce1a2160482bcc3cbb63e",
  ]) {
    assert.equal(isStoredImagePath(value), false, value);
    assert.equal(resolveMediaUrl(value, "https://9antra.tn/api"), value);
  }
  assert.equal(isStoredImagePath(null), false);
});

test("testimonial item for the carousel", () => {
  const apiUrl = "https://9antra.tn/api";
  assert.deepEqual(
    toTestimonialItem({ _id: "1", url: "/uploads/testimonials/a.mp4", thumbnail: "data:image/jpeg;base64,xx", category: "pfe" }, { apiUrl }),
    { id: "1", videoUrl: "https://9antra.tn/uploads/testimonials/a.mp4", posterUrl: "data:image/jpeg;base64,xx", category: "pfe" },
  );
  assert.equal(toTestimonialItem({ _id: "2", url: "https://drive.google.com/file/d/x/preview", category: "formation" }, { apiUrl }).videoUrl, "https://drive.google.com/file/d/x/preview");
});

test("testimonial poster: stored image resolved, Drive link left to the carousel proxy", () => {
  const apiUrl = "https://9antra.tn/api";
  const stored = "/api/images/testimonial/6a9a79d2a6004008b020c92a?v=abcdef012345";
  assert.equal(toTestimonialItem({ _id: "3", thumbnail: stored }, { apiUrl }).posterUrl, `https://9antra.tn${stored}`);
  const drive = "https://drive.google.com/thumbnail?id=abc&sz=w1000";
  assert.equal(toTestimonialItem({ _id: "4", thumbnail: drive }, { apiUrl }).posterUrl, drive);
  assert.equal(toTestimonialItem({ _id: "5" }, { apiUrl }).posterUrl, undefined);
});

test("usable directly in .map() (the index is not taken for the API address)", () => {
  const items = [{ _id: "1", url: "/uploads/testimonials/a.mp4" }, { _id: "2", url: "/uploads/testimonials/b.mp4" }].map(toTestimonialItem);
  // Hors Vite (tests Node) : adresse locale par défaut, jamais « 0/uploads/… » ou « 1/uploads/… ».
  assert.deepEqual(items.map((item) => item.videoUrl), [
    "http://localhost:5000/uploads/testimonials/a.mp4",
    "http://localhost:5000/uploads/testimonials/b.mp4",
  ]);
});
